---
ados_distribution: internal
id: SPEC-STATE-LAYER
status: Current
created: 2026-10-30
last_updated: 2026-12-12
owners: ["engineering"]
service: delivery-os
summary: "The implemented state layer: an injected store identity, an append-only schema-versioned JSONL ledger as durable truth, disposable JSONL-scan and SQLite-index driver kinds over the same ledger, a bounded-tail append and size-fresh indexed reads whose cost does not grow with ledger history, an explicit whole-ledger verify with the optional open-time check, a bounded default fence wait with `--wait-ms`/`--no-wait`, and a best-effort host-local per-command fence-wait/hold/append telemetry entry, rebuild from the ledger alone including a post-salvage ledger, classified torn/unknown detection with verified-empty evidence, explicit guided terminal-tail salvage with quarantine, reusable validated artifact-boundary contracts, store-managed artifact read/get-or-create with runtime-edge random material, fail-closed storage exhaustion, key-set assertions with no default substitution, single-writer fences with one bounded acquire-time stale recovery that re-reads the lock immediately before removal, guarded by a transient recovery mutex, and the operator `state fence status`/`state fence recover` surface over the invoking store, atomic derived-document replace, least-privilege permissions with a documented Windows ACL contract, the provider park/announcement record kinds with the rebuildable provider-parks.json projection, the additive provider.profile-target lifecycle record kind, the additive closeout.operation outcome ledger, the additive commit.telemetry event ledger, the additive owner-gate.decision default-application ledger, the additive audit reservation/invocation kinds with a keyed chain and bounded read surface, the additive merge-domain gate-verification, waiver, and transaction kinds, the additive harness.telemetry session-group and capture-outcome kinds with the additive seat, resolved-model, duration, and observed-axis-absence payload members, the additive harness.telemetry.step and harness.telemetry.baseline families under the delivery.telemetry.storage.v1 storage identity with re-read migration, the additive economics.restart and economics.budget-exhaustion record kinds with the per-delivery economics fold, the spend read side's verified read-only consumer over those telemetry and transition records, the six additive queue scheduling kinds with the rebuildable queue-graph document, and the retro registry's three validated record kinds beside the independent evidence sidecar artifact family and the sibling action registry's two validated record kinds, the additive blocker.question and blocker.answer question-channel records, the seven additive daemon and external-effect record kinds, the six additive coordinator iteration, restart, stuck, exhaustion, wake, and fence record kinds with coordinator-scoped key prefixes and ledger-sequence folds, the two additive loop.session and loop.stop kinds carrying the CEO loop's durable session identity and its identity-scoped durable stop under loop-scoped key prefixes, and the change capsule's events.jsonl and candidates/ as file artifacts in the change folder, not state record kinds, and the ceremony runner's two additive record kinds beside its per-run artifact family, whose run status and durations are folds rather than stored documents, the dispatch lane's append-only `dispatch.lane-sync` and `dispatch.seat-binding` record families beside the queue ledgers, the dispatch operator surface's per-reference `dispatch-logs.<workspace>/<REF>/` harness-stdout artifact family beside the ledger, outside the record set, the derived-document set, the salvage path, and the repair path, the per-sweep-capped closeout runner-log destination `<state root>/closeout-lane-logs/<REF>/` outside the same sets, and the shared clone identity a linked worktree resolves with its main checkout, and the steer channel's three additive record kinds — `steering.message`, `steering.outcome`, and `steering.completion` — under one `steering.` boundary with a derived lifecycle and no derived document; and the lane containment's default-root-only state allow, which reaches `~/.jaiship-state/**` and discloses the absolute-override, repository-local and prior-identity roots as an accepted limitation with the operator remedy, while shell, glob, list and the withdrawn tool-call bound's live source are #468 residuals, not containment; and the resident state service of the same binary — `state.protocol.v1` over a length-prefixed local-only socket bound 0600 in a verified 0700 host root, one in-memory repository shard answered at a pinned sequence, the delivered six-field ledger used as the WAL with group commit (one positioned write and one fsync per writer batch), a rebuildable snapshot over the ledger, an idempotent sidecar-marked migration, and the O(1) file path preserved as the complete offline writer behind one warning line or a `state.service.unavailable` refusal."
links:
  related_changes: ["GH-174", "GH-175", "GH-176", "GH-177", "GH-179", "GH-181", "GH-182", "GH-183", "GH-222", "GH-223", "GH-224", "GH-225", "GH-227", "GH-229", "GH-230", "GH-232", "GH-233", "GH-234", "GH-235", "GH-236", "GH-237", "GH-238", "GH-240", "GH-241", "GH-287", "GH-288", "GH-289", "GH-291", "GH-292", "GH-295", "GH-296", "GH-298", "GH-320", "GH-335", "GH-346", "GH-348", "GH-354", "GH-365", "GH-404", "GH-422", "GH-434", "GH-436", "GH-427", "GH-472", "GH-489", "GH-493"]
  related_decisions: ["ADR-0003", "TDR-0004", "TDR-0005", "TDR-0040", "TDR-0056", "TDR-0057", "TDR-0058", "TDR-0082", "TDR-0089", "TDR-0090"]
---

# Feature: State Layer

## Overview

The state layer is the durable local substrate later verification reads through. A store is opened from an injected identity — level, workspace identifier, fence namespace, schema version, and a concrete state directory — and exposes one driver-neutral port: append, read with a key-set assertion, read the verified record list, replace a derived document, acquire/release/recover a fence, check integrity, repair a terminal torn tail, run the explicit guided salvage operation, and read or get-or-create a store-managed artifact.

### State root scope

A store is opened per repository. Two layers resolve its directory: the **host
root** — an absolute `<PREFIX>_STATE_DIR` environment override when set,
otherwise the injected home plus `brand.stateDirectoryName` — and the **clone
state root** `<host root>/projects/<clone identity>`, derived from the checkout's
identity marker (see [Repositories and the Host Overview](feature-projects.md)). An
invocation whose identity declares a prior identity selects the host root by one
extra step — the current default root when it exists, otherwise the prior
identity's default root, otherwise the current default root on first use — so it
still opens exactly one root and creates no second one (see
[Prior-identity host root](feature-projects.md)). Every
delivery artifact lives under the repository root; the host root keeps only the
host-wide documents: the derived host index `host-index.json` (the only host-wide
*index* document) and the host-wide owner-hold marker, plus the `projects/`
container and the declared `unbound/` scope.

The workspace identifier stays `default` inside every repository root and the
artifact names, modes, record kinds, fold rules, validation predicates, and
schema version are unchanged: isolation comes from the root, not from re-keying
the workspace. The delivered override-aware rule is the store's host-root rule,
so the store honours the override. A linked worktree opens the same store: the
identity marker lives in the git common directory of the clone, so the main
checkout and every linked worktree resolve one clone identity and one clone
state root — no path-derived substitute is ever minted, and a lane running in its
worktree writes exactly the store its main checkout reads. Migration of an
existing single store is one
directory move that rewrites nothing (see
[Migrating to Per-Repository Delivery State](../../guides/migrating-to-per-repository-state.md)).
The durable record of these choices is
[TDR-0022](../../decisions/TDR-0022-multi-repository-workstation-state-scope.md);
this page states the delivered behaviour and does not restate the decision.

**The lane containment reaches the default root only.** The committed lane harness
configuration allows the default host state root `~/.jaiship-state/**` in its
permission block (TDR-0089 C-1/C-2). A host root resolved through an absolute
`<PREFIX>_STATE_DIR` override, a repository-local default, or the prior identity's
root is outside that static allow, so a lane's read, grep and edit tools are
denied there with `Permission denied: external_directory`, the tool's failure
header naming the target path. The typed commands still open the resolved root;
the confinement is the harness tool surface only. The operator
remedy is to extend the committed block with the resolved root in a later change,
or to run the lane without the override after migrating the prior root with
`install migrate`. Shell, glob and list are not contained and the withdrawn
tool-call bound's live source is absent on the installed `2.3.2` store: a live
`bash: find / -maxdepth 2 -name passwd` succeeded and returned `/etc/passwd`; an
external `glob /etc/*.conf` returned `0 matches` with no refusal and no directory
named; the harness exposes no list tool; and the store keeps `session_part` empty
with live data in `session_message`. #468 tracks each residual.

The append-only, schema-versioned JSONL ledger is the single durable truth. The declared driver kinds select only the read/index strategy over that same ledger: the `jsonl` driver reads by verified scan, while the `sqlite` driver serves `read` and a key-prefix `readRecords` from a size-fresh disposable index in O(result) — the index carries a key index, so a prefix read is a key range query rather than a scan. The index records the ledger's byte size and header schema and is rebuilt once from verified ledger truth when it is absent, corrupt, or its recorded byte size differs from the ledger's current size (a size change); it stays disposable, is never truth, and no migration exists. An append, on either driver, derives its next sequence from a bounded constant tail window of at most 256 KiB — verifying only the tail's last-frame checksum and its link to the immediately preceding sequence, never the whole ledger. The append begins with the 252 KiB window inside that cap; when the last frame is longer than the window, it reads backwards from the end in bounded doubling chunks only until the last record line and its preceding link are framed. The read extent therefore grows at most with the size of the tail frames, never with ledger history, and a ledger smaller than the window is read whole. Full-ledger verification is explicit (`checkIntegrity`/`state verify`) or runs as the indexed read's one rebuild, and an optional open-time flag performs it at construction. No operation, result, or type on the public port discriminates by driver kind.

The `state` command family is the layer's command surface (repair, migrate, apply, verify, the `state fence status`/`state fence recover` operator verbs and the `state service` verbs); the layer itself performs no configuration read. Its durable consumers append through the fenced port and read through verified reads: the delivery registry writes `phase.transition` records and replaces the per-change phase-state document as a rebuildable fold of verified records; verify change reads transition history; the provider engine writes park and announcement records; closeout writes `closeout.operation` outcome records and reads them to converge on re-run; the commit primitive writes `commit.telemetry` events and reads them as convergence corroboration (the atomic transition record carries the landed SHA as primary evidence); the command audit ledger writes a reservation and an invocation record per audited command invocation under one shared fence and reads a keyed chain and bounded history; the retro registry writes `retro.level`, `retro.run`, and `retro.trigger` records under its own validated boundary while the retro evidence sidecar lives outside the store as a separate artifact family; the sibling action registry writes `retro.action` and `retro.action-closure` records under its own validated boundary in the same `retro.` key family and reads them to derive aging, closure, and window counts; the owner-gate SLA writes `owner-gate.decision` default-application records and reads them to stay idempotent; closeout writes `harness.telemetry` session-group and capture-outcome records and reads them to skip already-captured session groups; the opencode stream ingest writes one `harness.telemetry.step` record per completed step and one `harness.telemetry.baseline` record per session close; the resume economics path writes `economics.restart` events and one terminal `economics.budget-exhaustion` record per delivery and folds them into the per-delivery economics view; the merge transaction writes and reads the `merge.gate-verification`, `merge.waiver`, and `merge.transaction` records, and the board reads recorded waivers as gate evidence; the blockers channel writes `blocker.question` and `blocker.answer` records and reads them to derive open/answered closure; the coordinator supervisor writes `coordinator.iteration`, `coordinator.restart`, `coordinator.stuck`, `coordinator.exhaustion`, `coordinator.wake`, and `coordinator.fence` records and reads them to rebuild its decisions, budget epoch and ordinals, stuck verdict, wake dedupe, and instance lease; the loop supervisor writes `loop.session` and `loop.stop` records and reads them to re-find its recorded session, rebuild its stop fold, and render the status keys; and the status digest, the queue-ready ready-set, the brief, and the doctor diagnostic read the verified provider park fold and state-store verdicts while the status digest and brief also read the verified blocker fold, and the spend read side reads all three telemetry families — session groups, per-step records, and session baselines — plus the ref's transition history through the same verified port, all without writing anything. Store identity, paths, clock, and platform arrive as injected parameters; the state tier never imports branding and never derives a name.

### The resident state service

A resident `state service` process of the same binary owns one in-memory view per repository shard and is the write path a live host uses. It is started for the foreground (`state service start --foreground`) by its own unit, publishes liveness through the `state-service.lock` record and the `<host root>/state-service.sock` socket in the verified 0700 host root, and serves until `state service stop`. Its scope is the delivered per-repository-clone root: one service per host state root and one shard per repository project root, with the shard keyed by its root and no cross-root write ever composed. A linked worktree resolves its main checkout's root and therefore writes the same shard.

- **Protocol.** `state.protocol.v1` frames a 4-byte big-endian length prefix and a UTF-8 JSON body under a 16,777,216-byte frame bound; every connection opens with a `hello` handshake that offers a min/max version range and carries the client instance identity (pid and process start instant, build id, and the change ref or lane id when present), and the service answers the chosen version, its build identity and the served shards. Requests carry a per-connection monotone request id that the reply echoes; an unknown version, a malformed frame, an oversize frame, an unreachable service and a refusal pinned outside the retained sequence base are the declared refusal reasons. No token, credential, prompt text, transcript, diff or private payload crosses the protocol.
- **Pinned read and folds.** Every read answers at the shard's last applied sequence and returns it, so a caller can pin `atSeq` for a stable multi-call view; a sequence older than the retained base is refused `state.service.at-seq`, and one newer than the applied sequence is refused rather than waited for. The workflow state, the queue ready set, the leases and the parks are folds computed in the service over the shard's records at `atSeq` and returned to the client, so the client folds none of them. The change capsule's `events.jsonl` and the findings fold stay file-path reads beside the shard: the service neither reads nor writes capsule events, and a capsule append is never routed through the service.
- **The WAL is the delivered ledger.** The durable record body is unchanged: the six-field envelope (schema version, kind, key, sequence, checksum, payload) with the FNV-1a 64-bit payload checksum and the contiguous per-store sequence. The chain the service keeps is the in-memory last checksum plus that contiguous sequence, and `state verify` reconstructs and checks it on demand; the offline path reads and writes exactly the same bytes, so no seventh link field and no separate WAL file exist.
- **Group commit.** The service collects pending appends, assigns each record's sequence and checksum in memory, performs one positioned write of the whole batch followed by one fsync, and only then acknowledges every waiter with its sequence and checksum. A client's acknowledgement therefore follows one disk flush rather than one flush per writer and no caller serialises on the file fence. A crash before the flush lands nothing and the client retries; a terminal partial frame is truncated away, while a mid-record tear is refused `state.store.torn` with the position and the delivered salvage and repair discipline still apply.
- **Idempotent replay.** Within a process the `(client instance, request id)` pair returns its recorded outcome; across a restart a `(kind, key, payload digest)` match returns the prior sequence and checksum and lands nothing, so a retry after a lost acknowledgement is never a second write.
- **Snapshot.** A snapshot carries the shard's last sequence, its ledger byte offset, its last checksum, the folded latest value per key and the key-family index (`snapshot.<workspace>.json`, schema `delivery.state.snapshot.v1`). It is written by the delivered atomic temp-flush-rename technique at the first of 10,000 frames, 16 MiB or 60 s, and replay loads the snapshot and reads only the ledger suffix after its byte offset. The snapshot is a rebuildable projection, never a second truth: a stale, absent or corrupt snapshot is rebuilt from the whole ledger.
- **Migration.** `state service migrate` performs a verify-once full load of the existing ledger and writes a verified snapshot atomically; it is idempotent by snapshot freshness (sequence, byte offset and checksum) and resumable because the ledger itself is untouched. Its identity is a sidecar marker (`migration.<workspace>.json`, schema `delivery.state.migration.v1`) carrying the source digest, byte count, record count and per-root count, so no new ledger record kind is added. A second run over a fresh snapshot writes nothing, and an interrupted run leaves the ledger untouched and is rebuilt by the next run.
- **Offline fallback and refusal.** The invoking composition decides once per invocation. With no live service (no lock, or a lock whose holder is dead) or with `--no-service`, every read and write uses the O(1) file path and a write prints one warning line naming the fallback. With a live lock whose socket is unreachable, a gating write and an unreadable read are refused `state.service.unavailable` and never fall back, because two writers must never exist on one root. CI and single-shot commands therefore never require the service, and the service is never a single point of data loss.
- **Telemetry.** The service reports queue depth, fsync latency, append rate, client wait time and snapshot cadence through `state service stats` and appends the same five facts to the host-local `service-telemetry.<workspace>.jsonl` artifact; each gating write leaves one identity record in `service-audit.<workspace>.jsonl`. Telemetry and audit are non-gating artifacts outside the ledger: a failure to append one changes no record and no exit code.
- **Bounded by this change.** The service serves one shard and migrates one project root; host, change and cross-repository sharding, WAL rotation, sealing, compaction and retention beyond the snapshot base stay outside it.

## Business Context

- **Problem:** Without durable state and integrity discipline, later verification reads either nothing or unverified bytes; corruption presents as empty truth, concurrent writers corrupt shared stores, and partially written documents masquerade as landed mutations.
- **Affected users:** The delivery registry and later consumer stories (status, verify-change), and the operators and agents that rely on their verdicts.
- **Value:** One truthful substrate with classified failures, so "no data" and "corrupt data" are never confused.

## User Experience & Functionality

### Capabilities

- **Injected identity:** level (`local` implemented; `project` and `global` declared), caller-supplied workspace identifier, fence namespace, schema version (`delivery.state.v1`), and the state directory. Identical inputs yield identical identity; a `project` or `global` request fails `state.level.unsupported` with no filesystem effect and no silent local fallback.
- **Ledger truth:** every append lands one LF-terminated JSON object carrying schema version, record kind, store-scoped key, contiguous store-scoped sequence, checksum, and a JSON-compatible payload. Earlier bytes are never rewritten. Every derived-document mutation is first a ledger record.
- **Driver kinds:** `jsonl` verified scan and `sqlite` derived index. The index is disposable and never truth; divergence is detected on read and rebuilt from the verified ledger — including a post-salvage ledger, where the rebuild converges with the verified scan — and reported, or the read fails `state.write.failed`. Salvage never reads or mutates the index; the next indexed read rebuilds from the salvaged ledger.
- **Torn-state detection:** a size-fresh indexed read serves without a whole-ledger verification; it confirms the ledger's current byte size and the last frame's checksum and sequence link against the index's recorded size and count, and when the byte size changes it rebuilds the index once from a verified whole-ledger read. A tear — framing break, truncated tail, sequence gap/duplicate/reset, or checksum mismatch — is detected by that rebuild (a ledger byte-size change), by the explicit `state verify`/`checkIntegrity`, or by an append that finds a torn or unframed tail while framing its bounded tail window — growing the read backwards in bounded chunks until the last record line and its preceding link are framed, so a truncated tail larger than the normal window is still read and refused — and it fails `state.store.torn` with a store path and record position only — never payload or checksum bytes — and remediation guidance that points at inspection and the explicit salvage operation. A same-size, mid-file, in-place tamper is caught only by explicit verification or the next size-changing rebuild, not by every read. Index/ledger divergence (indexed kind) is resolved by rebuilding from verified ledger truth with a reported rebuild, or the read fails `state.write.failed`; it is never served as a stale value.
- **Unknown-kind detection:** a record kind or payload schema that is undeclared at a validated boundary fails `state.store.unknown` with the store path and record position, distinct from the version-scoped `state.schema.mismatch`; a boundary never serves a silent zero or an empty list for it.
- **Boundary validation:** reusable artifact-boundary declarations carry the record kinds, payload schema identifiers, record identities, typed required fields, and closed vocabularies a consumer owns under one store-scoped key prefix. Reads validate every owned record before any value returns and classify the four verdicts distinctly (valid, verified-empty, torn, unknown); writes admit only schema-conforming records and refuse the rest with `state.store.unknown` and `not_landed`, filling in no default. The raw store port stays kind-agnostic; "undeclared" is boundary-relative. The delivery registry declares its own boundary; the retro registry declares three additive kinds under the `retro.` prefix; the action registry declares two additive kinds under the `retro.action` scope with the `retro.actions:` and `retro.action-closures:` key prefixes; the ceremony runner declares two additive kinds under the `ceremony.` prefix; the steer channel declares three additive kinds under the `steering.` prefix; and reusable declarations applied to test-only artifact families exercise the same contract in tests.
- **Verified-empty:** an absent (or zero-record) store is explicit verified-empty evidence. It satisfies only an empty key-set declaration; a non-empty declaration fails `state.keys.missing`. Verified-empty and torn are never conflated.
- **Key-set assertions:** a read declares its required keys; a missing declared key fails `state.keys.missing` naming exactly the missing keys. Present keys return recorded values exactly, including `0`, `""`, `false`, `null`, and empty collections. No default is substituted.
- **Terminal-tail repair:** the explicit repair operation removes a terminal truncated tail — the bytes after the last complete frame, accepted only when every complete line before it verifies — and reports the removed byte and frame counts; a verified or empty ledger is a reported no-op, and any other tear, including a truncated tail whose complete-lines prefix is itself broken, refuses `state.store.torn` with zero byte mutation. Repair discards the removed bytes and appends no record; salvage is the guided path that preserves them.
- **Guided salvage:** the explicit, fenced salvage operation truncates a terminal torn tail to its last valid frame, appends one classified `state.salvage` record under the store-scoped key `state.salvage` with payload schema `delivery.state.salvage.v1` describing the salvage (tear position, quarantine reference, counts — never payload or checksum bytes), and returns a salvage evidence report naming the truncation offset, quarantined extent, and record counts. The record kind is additive within `delivery.state.v1`; no schema-version bump or migration exists. No automatic or read-triggered repair exists: reads classify and change nothing. A mid-record integrity break — including a tear whose first break is mid-record and whose final frame is also truncated — refuses with `state.store.torn` and zero byte mutation before any write, preserving the bounded terminal-tail repair model. Salvage is terminal-tail only: on a verified or empty ledger it is a reported no-op, and an absent ledger returns a no-op outcome with verified-empty evidence. Salvage failures reuse existing identities — a mid-record tear is `state.store.torn`, an exhausted write is `state.storage.exhausted`, any other salvage or quarantine write failure is `state.write.failed`, a permission violation is `state.permission.denied`, and fence contention is `state.lock.busy`.
- **Fail-closed storage exhaustion:** an append, derived-document replace, or salvage write that cannot complete for storage exhaustion fails `state.storage.exhausted` with `not_landed` and storage-exhaustion remediation; the ledger stays at its last valid frame, no partial frame is appended, and the document target stays at its previous version (or absent). The runtime edge re-raises a full-device or settled-quota failure (`ENOSPC`, `EDQUOT`, `EFBIG`) in a distinguishable form the facade maps to that code. Every other write error keeps `state.write.failed`; a failed index rebuild keeps `state.write.failed`.
- **Single-writer fences:** acquisition binds a caller-supplied token to a lock file created exclusively. It waits by default for a bounded number of attempts with small deterministic jitter — about 40 attempts at a 25 ms retry base plus 0-10 ms jitter, roughly 1.0-1.4 s — so transient contention inside the bound is absorbed; the global `--wait-ms <n>` bounds the wait and `--no-wait` makes one attempt. Only after the bound does a second acquisition fail `state.lock.busy` (transient, retryable), with `attempts` and `bound` in the failure location; a refused acquisition adds no handle. Writes are unrepresentable without the acquired handle; reads never require it.
- **Staleness and recovery:** a fence whose injected-clock age exceeds the injected staleness window (`staleFenceMs`, 30 s by default) is detectably stale, and a fence younger than that window is never removed. `acquireFence` performs one guarded acquire-time recovery per call: when the observed fence is held and stale it re-reads the lock state immediately before removal and removes the fence only when it is still held and still stale, exactly once, then falls through to its own create attempt, so a `--no-wait` call performs one recovery and one acquire attempt in the same call. The staleness must be recorded on a parseable fence: an empty or half-written fence is not removed by acquire-time recovery, so a fence caught mid-creation is never stolen. A transient `fence-recovery.<workspace>.lock` mutex serializes the observe, re-read and remove sequence, so two concurrent recoverers cannot interleave and remove a fresh fence, and a mutex left by a crashed recoverer ages out at the same staleness window. The wait bound, attempt count and `state.lock.busy` envelope are unchanged.
- **Operator fence surface:** `state fence status` reads the invoking store's fence and reports held, stale and the recorded token without writing; `state fence recover` clears exactly a stale fence and reports the token it displaced, while a live fence refuses `state.lock.busy` and is left byte-identical. Both verbs run over the invoking store through the delivered `fenceStatus`/`recoverFence` port members, which name the recovering writer with a fresh token and never repair the ledger.
- **Atomic replace:** a derived document is written to a same-directory temporary, flushed, and renamed over the target. The observable target is the previous or the new version, never partial. Stale temporaries are removed on the next open and never read as content.
- **Least-privilege permissions:** creation applies POSIX mode `0700` to the state directory and `0600` to every store-managed file after creation, independent of the inherited umask; open verifies the same exact bits and a violation fails `state.permission.denied` instead of continuing permissively. The quarantine directory and its artifacts are held to the same contract and verified on store open. On Windows the same port applies and verifies a current-user-only ACL.
- **Failure identity:** the nine state codes (including `state.storage.exhausted` and `state.store.unknown`) are declared in both the machine error table and the documented error table, and the bidirectional sync check is binding: a code change in one table without the other fails. All state failures carry consequence `not_landed`, and each is triggerable by a real behaviour.
- **Provider availability records:** the provider engine persists `provider.park` and `provider.announcement` records as additive kinds inside the existing state schema, with payload schemas `delivery.provider.park.v1` and `delivery.provider.announcement.v1`. It folds verified ledger truth into the rebuildable derived document `provider-parks.json` (`delivery.provider.parks.v1`). Park expiry is derived at read time; no expiry write or delete exists, and a park observed after expiry stays `expired` with no `cleared` write.
- **Closeout outcome records:** the closeout transaction persists one `closeout.operation` record per attempted operation outcome as an additive kind inside the existing state schema, with payload schema `delivery.closeout.operation.v1` under the store-scoped key prefix `closeout.operations:`. Each payload carries exactly the new operation record; history is folded from the verified ledger records on read, so storage grows linearly with operations. Apply uses one single-writer fence; reads are verified; the first terminal outcome per operation identity is authoritative; each record's identity, types, closed vocabularies, canonical arguments, target, and evidence validate before admission, and a malformed record is a classified `state.*` failure, never zeros. No schema-version bump or migration is required.
- **Commit telemetry records:** the commit primitive persists one `commit.telemetry` record per landed commit as an additive kind inside the existing state schema, with payload schema `delivery.commit.telemetry.v1` under the store-scoped key prefix `commit.telemetry:<REF>`. Each payload carries the commit identity, message source, transport, token spend, landing timestamp, the transition identity when the commit belongs to an atomic completion, and any recorded transport failovers; it never carries message bodies, diff content, or secret material. Every append uses one single-writer fence, reads are verified, and a malformed record is a classified `state.*` failure. Emission is non-gating: the commit primitive discloses a failed append instead of failing the landed commit. No projection document exists and no schema-version bump or migration is required.
- **Target-profile records:** the profile lifecycle persists one `provider.profile-target` record as an additive kind inside the existing state schema, with payload schema `delivery.provider.profile-target.v1` under the store-scoped key `provider.profile-target`. The payload carries the current target profile, the reason (`selection`, `switch`, or `revert`), the previous target, the revert condition when present, and bounded evidence. The latest record wins; appends use one single-writer fence, occur only on change, and are verified by a post-append read. No schema-version bump, migration, or derived projection exists. The profile contract is in [Provider Profiles and Watching](feature-provider-profiles.md).
- **Economics records:** the resume economics path persists two additive kinds inside the existing state schema under the per-delivery store key `economics/<workItemRef>`, following the `commit.telemetry` record pattern: `economics.restart` with payload schema `delivery.economics.restart.v1`, one record per admitted restart, and `economics.budget-exhaustion` with payload schema `delivery.economics.exhaustion.v1`, one terminal record per delivery. A restart payload carries the work item, run, session identity, ordinal, classified restart reason, optional re-pay token classes, optional observed unique-progress tokens (`null` when observed but unavailable), and recorded time. A terminal payload carries the classified reason `dispatch.restart-budget-exceeded`, the restart count, the resolvable history reference, the terminal marker, the declared option pair, and recorded time. Every append uses a fresh single-writer fence and a post-append verified read; a replay of the same `(run, ordinal)` appends no duplicate; the first refusal that observes exhaustion appends the single terminal record and later refusals re-read it. A duplicate or gapped ordinal, a second terminal record, a malformed payload, or an unknown kind under the delivery key is a classified `state.*` failure, never a fabricated count or zeroed history. No schema-version bump, migration, or derived projection is required; the economics view is a pure fold over verified records.
- **Owner-gate decision records:** the owner-gate SLA persists one `owner-gate.decision` record per default application as an additive kind inside the existing state schema, with payload schema `delivery.owner-gate.decision.v1` under the store-scoped key prefix `owner-gate.decisions:`. Each payload carries exactly the new decision: gate id, gate kind, work-item ref, applied default, application time, crossed threshold in milliseconds, and the declared clock-source marker. The first application per gate id is authoritative; a replay returns the existing record and appends nothing, while a distinct gate id is never suppressed. Appends use one single-writer fence and a post-append verified re-read that requires exactly one new record; a wrong record kind under the prefix, a malformed payload, or two records for one gate id is a classified `state.store.torn`, never a zeroed history. The history read that backs idempotency is performed by the board surface only when a gate is currently default-eligible (conditional-read boundary; see [Owner-Gate SLA](feature-owner-gate-sla.md)); the ledger's own idempotency and torn classification are unconditional once the read happens. No schema-version bump or migration is required.
- **Audit ledger records:** The command audit ledger persists two additive kinds inside the existing state schema: `audit.reservation` (payload schema `delivery.audit.reservation.v1`, payload `{auditSeq, runId, chainValue}`) and `audit.invocation` (payload schema `delivery.audit.invocation.v1`, the 13 audited invocation fields), both under the store-scoped key `audit.invocations`. One shared fence serializes the audit domain; the reservation is appended first and carries the durable ordinal, then the invocation record carries the same ordinal. Both kinds carry a `chainValue` keyed by the store-managed chaining-key artifact, so the chain spans processes and covers orphaned reservations. A reservation whose invocation record is absent from the verified ledger is reported as an in-band skipped-ordinal finding, not an error. The bounded, filtered, library-only read surface validates its query, acquires no fence, and writes no audit record; its underlying verified read may rebuild the disposable derived index as reported evidence. The full contract is in [Command Audit Ledger](feature-audit-ledger.md).
- **Harness telemetry records:** The closeout capture persists additive `harness.telemetry` records inside the existing state schema. One record per captured (session, agent, model) group carries the neutral statistics payload schema `delivery.harness.telemetry.v1` under the store-scoped key prefix `harness.telemetry:<workItemRef>`; one capture-outcome record per delivery run carries schema `delivery.harness.telemetry.capture.v1` under `harness-telemetry-capture:<workItemRef>:<runId>`, using the same record kind. Both payloads carry numeric statistics and identity references only — never prompt text, message bodies, transcripts, diffs, tool output, or credential material. Every append uses the single-writer fence and is verified post-append; session-group capture is idempotent by (work item, run, session, agent, model) and the capture outcome by (work item, run), so a re-run appends nothing for already-captured session groups or runs. The capture-outcome payload also carries the additive optional counted `absences` by closed reason, the counted `unattributedAttempts`, and the counted `attemptTruncation` mark. A malformed or wrong-kind record under either prefix is a classified `state.*` failure, never a zeroed capture. The state store's schema version is unchanged and the closeout families add no derived projection; the v2 families carry their own declared storage identity.
- **Captured harness row additions:** the `harness.telemetry` session-group payload gains the additive optional `seat`, `resolvedModel`, `durations`, and `absentObservedAxes` members under the unchanged `delivery.harness.telemetry.v1` identity. The payload projection persists every one of them and every declared warning reason, a pre-change payload still parses with those fields explicitly absent, and the declared empty-string placeholder in `agent`/`model` survives projection unchanged — it is never coerced to `null`, dropped as empty, or re-read as an identity, because the machine absence signal is `absentObservedAxes`. No separate observed-model member is persisted: the delivered `agent`/`model` are that fact, so a row states each observed identity exactly once. The record kind, key prefix, schema version, and idempotency identity are unchanged.
- **Harness telemetry v2 records:** the opencode stream ingest persists two further additive kinds inside the existing state schema: `harness.telemetry.step` (payload schema `delivery.harness.telemetry.step.v1`, store-scoped key prefix `harness.telemetry.step:<workItemRef>`), one record per completed step, and `harness.telemetry.baseline` (payload schema `delivery.harness.telemetry.baseline.v1`, prefix `harness.telemetry.baseline:<workItemRef>`), one record per session close. Both payloads carry the declared storage version `delivery.telemetry.storage.v1`, numeric statistics in harness-reported units, identity references, and time windows only — never prompt text, message bodies, transcripts, diffs, tool output, or credential material. Every append uses a fresh single-writer fence and the verified append path. Reads validate every owned record: a torn or shape-invalid record is `state.store.torn`, an unsupported storage version is `state.schema.mismatch`, and an unknown store condition is `state.store.unknown`. A storage-version bump migrates by re-reading the versioned source; stored records are never mutated in place and none is dropped. Growth is linear — one append per captured step and one per session close — with no compaction, backfill, or derived document.
- **Dispatch harness-stdout artifact family:** the dispatch operator surface persists a streaming harness's own stdout for one work-item reference under `dispatch-logs.<workspace>/<REF>/` beside the ledger. The family is one directory per reference holding one append-only file per stream the reference opens (spawn, resume, or deliver), created when that stream starts and before its first yielded value. It lives outside the store's record set, outside the derived-document set, and outside the salvage and repair paths: it is not a record kind, carries no schema identity or key prefix, and never enters any record, evidence list, envelope, or derived document. Every file is `0600` and receives only `O_APPEND` appends; each file is at most 1,048,576 bytes, enforced by starting the stream's next segment rather than by modifying bytes already written, with a yielded value longer than the cap continued across the boundary rather than dropped. The writer keeps the newest two files per reference and removes older ones best-effort, so one reference's family is bounded at 2 × 1,048,576 bytes; retention is the only deletion path. The declared transformation is every yielded value followed by exactly one LF, so the concatenation of one stream's files in name order reproduces its value stream exactly; an unterminated tail is a torn write and the reader drops it rather than serving it as content. The family is never a record, never an evidence reference, and never a salvage or repair input. The full contract is in [Dispatch Engine](feature-dispatch-engine.md) and [TDR-0058](../../decisions/TDR-0058-dispatch-session-output-artifacts-and-transcript-read-seam.md).

- **Change capsule is not a state record:** The capsule `events.jsonl` and `candidates/` are file artifacts inside the change folder. They have their own append-only framing, validation, lock, sequence, event-key dedup, and terminal-close discipline, and they are not appended through the state port, not a state record kind, and not part of store salvage or index rebuild. The capsule and the state-layer event log are two streams with two owners; harness telemetry stays in the state log and is never copied into the capsule. The state schema version, record kinds, and boundary declarations are unchanged by the capsule. See [Change Capsule](feature-capsule.md).
- **Typed working state is not a state record:** The change-folder open-items store (`chg-<ref>-open-items.yaml`) is a committed, tool-written artifact with its own schema, canonical emission and content revision; it is never appended through the state port, is not a record kind, and is not salvage or repair input. The only thing this layer holds for it is the per-change write lock under `<state root>/change-locks/<REF>.lock` — host-local, uncommitted, and outside the record set. See [Typed Open-Items Store](feature-open-items-store.md) and [Change Write Transaction](feature-change-write-transaction.md).
- **Read telemetry is not a state record:** The context bundle's read records live in a host-local JSONL store at `<state root>/read-telemetry/<REF>/read-telemetry.jsonl`. The file has the schema identifier `delivery.read-telemetry.v1`, one record per served bundle or on-demand fetch, and an atomic append under its own file write. It is not a record kind, carries no key prefix, enters no derived document, and stays outside the state store's record set, salvage path and repair path. An absent state root refuses the record and never the read. See [Context Bundle](feature-context-bundle.md).
- **Per-command fence telemetry is not a state record:** a writing CLI command's invoking store hands one host-local append-only `telemetry.<workspace>.jsonl` entry beside the ledger to an injected sink, carrying the fence wait, fence hold and append durations plus the attempt and append counts. The artifact is best-effort: an absent or unwritable file changes no command exit code or payload, and it is never a ledger record, never a record kind, and never enters a derived document, the salvage path or the repair path. Core stays I/O-free — the write is the composition's — and the audit store and the MCP store are separate compositions that are not covered. Read telemetry is likewise separate; the two artifacts share only the host-local location.
- **Retro registry records:** The retro registry persists three additive kinds inside the existing state schema under the `retro.` key prefix: `retro.level` (payload schema `delivery.retro.level.v1`; level name, level id, scope kind, trigger declaration, and implementation status), `retro.run` (payload schema `delivery.retro.run.v1`; run id, level, mode, scope, counts, consumed-source verdicts, and pipeline-truth verdict), and `retro.trigger` (payload schema `delivery.retro.trigger.v1`; trigger name, kind, cadence, and owning binding). The boundary validates kind, payload schema, identity, required fields, and closed vocabularies; a nonconforming write refuses `state.store.unknown` with `not_landed`. Reads classify valid versus verified-empty, report entry-level malformations in band, and propagate torn/unknown state identities. The six level records and the `memory-audit` trigger are seeded additively and idempotently by identity under one fence. The full contract is in [Retro Evidence Pipeline](feature-retro-pipeline.md).
- **Action registry records:** The sibling action registry persists two additive kinds inside the existing state schema under one validated boundary: `retro.action` (payload schema `delivery.retro.action.v1`; the five contract fields, verification artifact, outcome verifier, rollback condition, level, improvement window, and filing instant) under the store-scoped key prefix `retro.actions:`, and `retro.action-closure` (payload schema `delivery.retro.action-closure.v1`; route, plane, decision, justification, both closure planes, window state, and decision instant) under `retro.action-closures:`. Reads validate every owned record before any value returns, classify valid versus verified-empty, and report entry-level malformation in band; torn and unknown store identities propagate unchanged, and a nonconforming write refuses `state.store.unknown` with `not_landed`. The boundary declares no schema-version bump and no migration, and the delivered retro-registry boundary's exactly-three declaration is unchanged; its read skips the sibling action kinds, which share the `retro.` key family. The full contract is in [Retro Action Registry](feature-retro-action-registry.md).
- **Closeout lane-log destination:** when closeout removes a lane's worktree, the lane's runner-log entries under `<worktree>/tmp/run-logs-runner` are copied newest-first to `<clone state root>/closeout-lane-logs/<workItemRef>/` under a 33,554,432-byte cap. The cap bounds one sweep: an entry left uncopied is disclosed as a truncation fact on the applied worktree step (`truncated` with the omitted byte count), never silently. No source entry leaves the worktree until its copy is placed and verified (a new entry by its placed byte count, a merged entry file by file), and a date entry an earlier sweep placed is merged rather than replaced, so the destination accumulates across sweeps of one reference. The `tmp/tmpdir` gate scratch and the top-level ad-hoc `tmp/*.log` files are never preserved. The directory is an artifact, not a record kind: it carries no schema identity or key prefix, never enters a record, evidence list, envelope, or derived document, and stays outside the store's record set, derived-document set, salvage path, and repair path. Its contract is in [Closeout Transaction](feature-closeout.md).
- **Independent evidence sidecar:** Collector evidence is an append-only JSONL artifact family (`retro-evidence.<workspace>.jsonl`) beside the delivery store, structurally outside its ledger, header, index, fence, and derived documents. Its chaining key is a distinct store-managed artifact (`chain-key.retro.<workspace>.json`), and appends are serialized by `retro-evidence.<workspace>.lock`. The sidecar is collector-write-only and chain-verified on every read; it is not a state record kind and never enters the state store's salvage or repair path. The full contract is in [Retro Evidence Pipeline](feature-retro-pipeline.md).
- **Store-managed artifacts:** The public port exposes `readStoreArtifact` and `ensureStoreArtifact` for the store-layout artifact family beside the header and fence files. `readStoreArtifact` fails `state.keys.missing` when the artifact is absent, `state.permission.denied` when its bits violate the least-privilege contract, and `state.store.torn` when the file cannot be read; a consumer that decodes the content classifies malformed content as torn as well. `ensureStoreArtifact` reads the artifact or creates it once from runtime-edge cryptographic random material under the same permissions; an artifact absent while any guarded record kind exists is `state.keys.missing` and is never silently regenerated. The capability adds no schema-version bump, no driver discriminant, and no new runtime-API location; the only runtime addition is the driver-edge `randomHex` hook.
- **Blocker question and answer records:** the typed blocker channel persists two additive kinds inside the existing state schema — `blocker.question` with payload schema `delivery.blocker.question.v1` and `blocker.answer` with payload schema `delivery.blocker.answer.v1` — under the store-scoped key prefixes `blockers.questions:` and `blockers.answers:`. One boundary declares both kinds under the `blockers.` key prefix with their identity fields, required fields, and the closed `type` and `audience` vocabularies. A question record carries `schemaId`, `id`, `type`, `audience`, `lane`, `ref`, `question`, `options[]`, and `askedAt`; it is immutable once appended and its open/answered status is derived at read time from answer presence. An answer record carries `schemaId`, `questionId`, `answeringAudience`, exactly one of `choice` or `text`, `answeredAt`, `applied: false`, and the embedded `laneResume` projection. The first answer per question id is authoritative. Each append validates the payload against the declared kind, acquires one single-writer fence, appends one record, re-reads for coverage, and requires the verified record count to increase by exactly one. An undeclared kind, an undeclared payload schema, a missing required field, or a closed-vocabulary value is `state.store.unknown`; a duplicate question id, a duplicate answer for one question id, a structural violation inside a declared record, an answer record with both or neither answer channel, an `applied` value other than `false`, or an inconsistent resume projection (mode against `sessionReentry`, `capabilitySource`, and the fallback prefill marker) is `state.store.torn`. A verified-empty store is explicit evidence of no questions. No schema-version bump or migration is required.

- **Ceremony run and step records:** the ceremony runner appends two additive kinds inside the existing state schema — `ceremony.run` with payload schema `delivery.ceremony.run.v1` under the key prefix `ceremony.runs:` and `ceremony.step` with payload schema `delivery.ceremony.step.v1` under `ceremony.steps:` — through one boundary declared under the `ceremony.` key prefix with their identity fields, required fields, and closed `origin`, `kind`, `outcome`, `slot`, and `verification` vocabularies. One run record lands per run identity `(ceremony, scopeKey, window)`; one step record lands per attempted step, and a re-attempt appends again rather than rewriting history. Each append acquires one single-writer fence and performs a post-append verified re-read requiring exactly one new record. A nonconforming payload refuses `state.store.unknown` with `not_landed` and fills no default; a read classifies valid, verified-empty, torn, and unknown distinctly, and an entry-level malformation is classified in band. Run status, run duration, and per-phase durations are pure folds over the verified step records, and no derived run document exists. The kinds, payloads, and boundary add no schema-version bump and no migration. The companion per-run artifact family lives beside the ledger outside the store's record set; see [Ceremony Runner](feature-ceremony-runner.md).

- **Steer message, outcome, and completion records:** the steer channel appends three additive kinds inside the existing state schema — `steering.message` with payload schema `delivery.steering.message.v1` under `steering.messages:<id>`, `steering.outcome` with `delivery.steering.outcome.v1` under `steering.outcomes:<id>`, and `steering.completion` with `delivery.steering.completion.v1` under `steering.completions:<id>` — through one boundary declared under the `steering.` key prefix with their identity field, required fields, and the closed `scope`, `kind`, `priority`, and `outcome` vocabularies. One immutable message record lands per note id; exactly one outcome record lands per resolved note, either an `applied` outcome carrying the four-member receipt or an `expired` outcome carrying its reason; and one completion record lands per landed note, the first authoritative. Each append acquires one single-writer fence, validates the payload at the boundary before any byte lands, and requires a post-append coverage read proving exactly the expected new record count; the read point's batch landing appends every due note's outcome under one fence and verifies the whole batch (+N) or reports nothing landed. A duplicate message id, a second outcome or completion for one id, a completion for a note with no applied outcome, or a coverage mismatch fails `state.store.torn`; a nonconforming payload refuses `state.store.unknown` with `not_landed`. The note lifecycle (`queued`, `landed`, `expired`, `completed`) is a pure fold over the three families, and no derived document exists. The kinds, payloads, and boundary add no schema-version bump and no migration; see [Steer](feature-steer.md).

### Store layout

One store per workspace inside the injected state directory:

| Path | Purpose |
|---|---|
| `ledger.<workspace>.jsonl` | append-only durable truth |
| `header.<workspace>.json` | store schema version |
| `index.<workspace>.sqlite` | disposable derived index (indexed kind only) |
| `fence.<workspace>.lock` | single-writer lock token |
| `fence-recovery.<workspace>.lock` | transient mutex serializing one stale-fence observe, re-read and remove sequence; created and removed by the recovering writer, aged out at the fence staleness window, never a record |
| `documents.<workspace>/` | atomically replaced derived documents, including `phase-state.<REF>.json` and `provider-parks.json` |
| `chain-key.<workspace>.json` | store-managed chaining-key artifact for the command audit ledger; created once at the runtime edge, read by every later process, `0600`, never served as a derived document |
| `retro-evidence.<workspace>.jsonl` | append-only evidence sidecar outside the delivery ledger; collector-write-only, chain-verified on every read, forever retention |
| `retro-evidence.<workspace>.lock` | collector fence serializing sidecar appends |
| `chain-key.retro.<workspace>.json` | distinct store-managed chaining-key artifact for the evidence sidecar; 32 random bytes generated once at the runtime edge, `0600`, separate bytes from the audit chain key |
| `quarantine.<workspace>/` | post-tear bytes preserved by an explicit salvage, named deterministically per tear, never served as content |
| `ceremony-artifacts.<workspace>/` | the ceremony runner's per-step artifact family: one JSON file per writing step in the ceremony-artifact slot (`<runId>.s<index>.json`) or per output slot with a content digest, `0600`, forever retention, outside the ledger, the derived-document set, and the store's salvage and repair path |
| `dispatch-logs.<workspace>/<REF>/` | the dispatch operator surface's per-reference harness-stdout artifact family: one append-only file per stream the reference opens, each `0600` and at most 1,048,576 bytes by segmentation, the newest two retained so the family is bounded at 2 × 1,048,576 bytes; outside the ledger, the derived-document set, and the store's salvage and repair path, and never a record or evidence reference |
| `closeout-lane-logs/<REF>/` | the destination of a lane worktree's preserved runner logs: one directory per run date copied newest-first under a 33,554,432-byte per-sweep cap, each placed file verified, same-date entries merged and accumulated across sweeps, any truncation disclosed on the applied step; the gate scratch is never copied; a plain directory artifact outside the ledger, the derived-document set, and the store's salvage and repair path, never a record or evidence reference |
| `change-locks/<REF>.lock` | the per-change exclusive lock serializing typed change-folder writes: one file per change ref, created exclusively and removed on release, never committed and never inside the change folder; a lock older than the declared staleness window is reported with its age and recovered only by an explicit operator act. A plain artifact outside the ledger, the derived-document set, and the store's salvage and repair path, never a record or evidence reference |
| `snapshot.<workspace>.json` | the resident service's rebuildable shard snapshot: last sequence, ledger byte offset, last checksum, the folded latest value per key and the key-family index, `0600`, rewritten atomically at the declared cadence and rebuilt from the ledger when stale, absent or corrupt; never a second truth and outside the salvage and repair path |
| `migration.<workspace>.json` | the service's sidecar migration marker (`delivery.state.migration.v1`): source digest, byte count, record count, per-root count and completion instant, `0600`; written as the delivered atomic replace, and never a ledger record or a record kind |
| `service-telemetry.<workspace>.jsonl` | the service's append-only telemetry artifact: one line per sample carrying queue depth, fsync latency, append rate, client wait time and snapshot cadence; host-local, non-gating, outside the ledger, the derived-document set, the salvage path and the repair path |
| `service-audit.<workspace>.jsonl` | the service's append-only identity artifact: one record per gating write naming the instant, operation, root, request id and client identity; host-local, non-gating, and never a ledger record |

The service's single-instance lock (`state-service.lock`) and its local-only socket (`state-service.sock`) live in the verified 0700 **host root** beside the `projects/` container, not inside a project store, because one service serves the host root: the lock refuses a second start while its holder is alive and is replaced only when the recorded process is gone, and the socket is bound `0600` inside the verified root and refuses a path outside it.

The ledger header is also the compatibility surface for the installed binary (GH-346, F-7). The `install` lifecycle compares the artifact's accepted store-format identifier — the delivered `delivery.state.v1` constant, no new constant — with each enumerated root's `header.<workspace>.json` identifier, and with nothing else: no aggregate state version, no record scan, no negotiation, and no rewrite. The check is **read-only**: it reads header files only, one repository level below the effective host root, capped at 128 judged roots, decodes no ledger payload, visits nothing below a repository directory, and persists nothing into any state root. An absent root is `unchecked`, never `accepted`. On the write paths (`install`, `install rollback`) the verdict is **advisory** — one line per not-accepted root, exit code unchanged, because the artifact that fixes a mismatch must remain installable; on the report path (`install status`) it is the typed `install.state.incompatible` verdict at exit `1`, naming the root, the observed identifier, the accepted identifier, and the judged count. The delivered `state.schema.mismatch` hard gate is unchanged: it keeps its identity, its projection, and its remedy, and the new check never pre-empts, shadows, or re-words it.

The retro evidence sidecar, its collector fence, and its key artifact live in the same state directory but outside the delivery store's artifact set; they are not store-managed records and never participate in the store's salvage or repair operations.

### Delivery registry consumer

The delivery registry composes the public port without adding a runtime-API location. It appends `phase.transition` records under one store-scoped key per change; each landed payload carries the new transition plus the full verified history, so a verified read returns the history from the ledger record itself. A no-op transition appends nothing.

Reads and landings pass through the registry's declared artifact boundary: the boundary validates the record kind, payload schema, change-ref identity, required fields, and the closed operation/outcome vocabularies before any value returns or is written. A top-level payload that loses a declared field classifies `state.store.unknown`; a malformed nested transition entry remains `state.keys.missing`, and a refused write appends nothing.

The per-change phase state is a derived document (`phase-state.<REF>.json`) produced by a pure fold: a completion records the first-completion start and the latest completion, and a reopen clears `completed` while keeping the start. The projection is replaced atomically through the derived-document kind and is rebuildable from verified ledger truth; a torn store never produces one. Registry behavior is specified in [pm-notes lint and phase transitions](feature-pm-notes-lint-and-phase-transitions.md).

### Provider parks consumer

The provider engine composes the same public port without adding a runtime-API location. It appends `provider.park` records under the store-scoped key `provider.parks` and `provider.announcement` records under `provider.announcements`; each landed payload carries the full verified history, so a verified read returns the history from the ledger record itself. Persistence is fenced and occurs only in a mutating provider `resolve`; `quota` and `parks list` perform zero state writes.

The `provider-parks.json` derived document is a per-park-name fold of the latest record, ordered by expiry ascending then name lexical, with schema `delivery.provider.parks.v1`. It is replaced atomically only when park truth changes. Read paths fold verified ledger truth directly, so a missing or divergent projection is served from the fold with zero writes; the persisted document catches up on the next mutating resolve. A park is active while `expiresAt > now`, expired at `expiresAt <= now` with no write, and `cleared` only when a `cleared` record for a clear observed before expiry was appended; a park observed after expiry stays `expired` with no write, while the next mutating resolve emits its `provider.resumed` announcement. The provider vocabulary and read views are specified in [Provider Engine](feature-provider-engine.md).

### Closeout consumer

The closeout transaction composes the same public port without adding a runtime-API location. The CLI edge bridges the fenced `StateStorePort` to the closeout runtime (`createCloseoutStateRuntime`), so history reads, appends, and post-append coverage verification all execute over the same verified JSONL ledger driver. On apply it reads the verified records for `closeout.operations:<workItemRef>` through the port's `readRecords` view and folds the first terminal outcome per operation identity; it acquires one fence and appends one `closeout.operation` record per attempted operation outcome, with each payload carrying only that new record. Each append re-reads the folded history and fails `state.store.torn` when the verified record count differs from the expected count. A persisted `failed` record is retained as evidence but is not terminal, so a re-run re-observes provider state and retries safely. A malformed record or torn store is the classified `state.*` failure; an absent per-work-item key is an empty verified history, never a zeroed value or a torn store. The closeout record vocabulary and retry semantics are specified in [Closeout Transaction](feature-closeout.md).

### Status consumer

The status digest is a read-only consumer of the state layer. Its providers section folds verified ledger truth into active park views through the same read-only `readProviderParkViews` entry the provider command uses; it reads the `provider.park` history, applies read-time expiry, and never reads the persisted `provider-parks.json` projection as truth. Its `typed-questions` section reads the verified blocker ledger once per invocation through `readBlockerLedger` and folds answer presence into derived closure. One logical park-fold read and one logical blocker-ledger read occur per status invocation, and the fold's documented internal verified reads are not multiplied by status.

Status acquires no fence, appends no record, replaces no derived document, and never repairs or clears a park. An unreadable store is a classified `state.*` evidence code on a `degraded` providers section, never a command failure and never a "no parks" claim. The status contract and evidence model are specified in [Status Digest](feature-status-digest.md).

### Spend consumer

The spend read side is a read-only consumer of the state layer. `readSpendLedger` performs two verified reads in a fixed order: one multi-family telemetry read over the ref's `harness.telemetry` session-group records, capture-outcome records, v2 `harness.telemetry.step` records, and v2 `harness.telemetry.baseline` records, then the ref's `phase.transition` history — both through the same public port. Each read is presence-tolerant: an absent per-ref family or an absent store is explicit verified-empty evidence, while a torn, schema-mismatched, wrong-kind, malformed, or permission-denied read keeps the classified `state.*` identity and its delivered projection.

The consumer adds no record kind, payload schema, key prefix, append path, schema-version bump, migration, or derived projection. It acquires no fence, appends no record, replaces no document, and never repairs or salvages. Only when no telemetry record of either capture plane exists for the ref does it report the verified-empty evidence the spend fold classifies as `spend.telemetry-absent`; a baseline record alone is not presence. The command and the status digest section 8 consume this same read and fold. The consumer contract is specified in [Spend Read Side](feature-spend.md).

The `runId` cost join is a second pure fold over the same read: it adds no read of this layer, no record kind and no fence, and it reads the change's capsule events from the change folder rather than the ledger ([Cost Join and `spend change`](feature-cost-join.md)). `spend change` therefore performs exactly the one verified read described above, with no second measurement path.

### Dispatch attempts consumer

The `dispatch attempts` read side is a read-only consumer of the state layer. It performs exactly one verified ledger read of the retained `dispatch.attempt` records through the same public port. A torn, unreadable, wrong-kind, malformed, or permission-denied read keeps the classified `state.*` identity and its delivered projection, and is never reported as an empty history; an absent or empty attempt family is verified-empty evidence and a successful exit-0 read. The consumer adds no record kind, payload schema, key prefix, append path, schema-version bump, migration, or derived projection. It acquires no fence and appends no delivery evidence; because it opens a store it inherits only the host-index maintenance write (zero when unchanged) and the create-once clone identity marker. The dispatch repository binding marker is a different artefact and is never created, repaired, or re-persisted by the read.

### Queue-ready consumer

The `queue ready` ready-set is a read-only consumer of the same verified park fold. Its `provider-available` condition reads active park views through the same fold, applies read-time expiry, and never reads the persisted `provider-parks.json` projection as truth. One logical park-fold read occurs per invocation.

Queue ready acquires no fence, appends no record, replaces no derived document, and never repairs or clears a park. An unreadable store surfaces as `state-unreadable` evidence on the provider condition, never a command failure and never a "no parks" claim. The condition contract is specified in [Queue Ready](feature-queue-ready.md).

### Board consumer

The `board` command is the only owner-gate decision writer and reader. The CLI edge bridges the fenced `StateStorePort` to the board runtime, so the history read and the append run over the same verified JSONL ledger driver. A board run evaluates each included repository and reads that repository's decision history only when at least one of its gates is eligible for a default; a repository with no eligible gate performs no decision read, acquires no fence, and appends nothing.

On a default application the runtime calls `appendOwnerGateSlaDecision`, which returns the existing authoritative record without a fence when the gate id is already recorded, otherwise acquires one fence, re-reads the history, appends one `owner-gate.decision` record under `owner-gate.decisions:<gateId>`, re-reads to verify the count increased by exactly one, and releases the fence. A re-evaluation after application therefore honors the existing record and writes nothing. A wrong record kind, a malformed payload, a count mismatch, or two records for one gate id fails `state.store.torn`; no partial decision and no invented zero is served. The board contract is specified in [Board](feature-board.md) and [Owner-Gate SLA](feature-owner-gate-sla.md).

### Steer consumer

The `steer` command is the only writer of the three steering record kinds. The CLI edge bridges the fenced `StateStorePort` to the steer runtime, so the business read, the append, and the post-append coverage read all execute over the same verified JSONL ledger driver. `send` appends one message record, with a verified read for duplicate detection and a coverage check; `list` performs one verified read and writes nothing; `read` performs one verified read, plans the transitions, and appends the batch of outcomes under one fence with one coverage read, or appends nothing when no note transitions; `complete` performs one verified read and appends one completion record.

`readSteeringQueue` validates every owned record through the declared boundary, folds message, outcome, and completion presence into the derived lifecycle, and fails closed on a duplicate or orphaned record; an absent or empty steering family is verified-empty evidence rather than an unreadable store, while a torn, wrong-kind, malformed, or permission-denied read withholds the command at exit `2`. The phase fold and the blocker ledger the read point consumes are the delivered read-only surfaces of this layer. The channel contract is specified in [Steer](feature-steer.md).

### Blockers consumer

The `blockers` command is the only question and answer writer of the lane arm. The CLI edge bridges the fenced `StateStorePort` to the blockers runtime, so the business read, the append, and the post-append coverage read all execute over the same verified JSONL ledger driver. A publish performs one verified read, one fence, one append of a `blocker.question` record under `blockers.questions:<id>`, and one coverage read. An answer performs one verified read, one fence, one append of a `blocker.answer` record under `blockers.answers:<questionId>`, and one coverage read. A refused publish or answer performs no fence and appends nothing.

The change arm does not touch this ledger. `blockers add`, `clear`, `list`, `publish` and `answer` without `--lane`, and the `decisions` family, read and write the change-folder open-items store through the per-change write transaction, so a change-folder item never becomes a `blocker.*` record and never appears in the digest section, the brief anchor, the board `ASKS` section or the steer asks batch ([Typed Open-Items Store](feature-open-items-store.md), [Change Write Transaction](feature-change-write-transaction.md)).

`readBlockerLedger` validates every owned record, folds answer presence into the derived open/answered view, and fails closed on duplicate question ids, duplicate answers, an undeclared kind or payload schema, or a malformed payload; an absent or empty store is verified-empty evidence. The status digest and the brief are read-only consumers of the same verified read: each invocation performs one logical blocker-ledger read and renders the `typed-questions` section and its brief mirror without writing, fencing, or repairing. The channel contract is specified in [Typed Blocker and Question Channel](feature-blockers.md).
### Audit ledger consumer

The command audit ledger composes the same public port without adding a runtime-API location. It appends two record kinds under the store-scoped key `audit.invocations`: `audit.reservation` first, then `audit.invocation`, both inside one shared fence acquisition (`audit-<runId>`). The next ordinal is the highest reservation `auditSeq` in the verified audit read plus one, starting at `1` on an empty audit domain, so ordinal consumption is durable and monotonic across processes. The reservation chains from the preceding audit-domain record (or the chain anchor); the invocation chains from its reservation. The shared fence serializes the whole audit domain because every record participates in one chain.

The chaining key is durable store-managed material read and created through `readStoreArtifact`/`ensureStoreArtifact` as `chain-key.<workspace>.json`; the runtime edge supplies the random bytes. Open failures reuse existing identities: absent on a non-first open is `state.keys.missing`, unparsable content is `state.store.torn`, and wrong permission bits are `state.permission.denied`. Every later process reads the same artifact, so chain verification spans processes without false breaks.

The consumer also exposes a bounded, filtered, verified read surface. It validates the mandatory `limit` and the optional `scope`, `repo`, `command`, `outcomeClass`, `from`, and `to` filters (inclusive `[from, to]` over `startedAt`, an omitted side unbounded; exact-match string filters). An invalid query refuses with `input.value.rejected`; it acquires no fence and writes no audit record (a derived-index rebuild, if any, is reported by the store). The result reports matched and returned counts, in-band truncation, the full chain verdict, and the skipped-ordinal finding for any reservation whose invocation record is absent from the verified ledger. There is no unbounded dump path. The record vocabulary, chain alternation, read semantics, and failure behavior are specified in [Command Audit Ledger](feature-audit-ledger.md).

### Retro registry consumer

The retro registry composes the same public port without adding a runtime-API location. It declares one validated boundary over three additive kinds under the `retro.` key prefix: `retro.level`, `retro.run`, and `retro.trigger`. Every read validates the owned records and returns valid or verified-empty, reports entry-level malformations in band, and propagates torn/unknown state identities. Writes are validated at the boundary and appended under a caller-supplied fence carrying the declared `retro-registry` namespace; a wrong kind, payload schema, identity, field type, or closed-vocabulary value refuses `state.store.unknown` with `not_landed`.

Collection seeds the six level records and the `memory-audit` trigger additively and idempotently by identity, under one fence, and appends one `retro.run` record per collection run. Run records carry the level, mode, target scope, counts, consumed-source verdicts, and pipeline-truth verdict. The registry contract is in [Retro Evidence Pipeline](feature-retro-pipeline.md).

### Action registry consumer

The action registry composes the same public port without adding a runtime-API location. It declares one validated boundary over two additive kinds under the `retro.action` scope: `retro.action` under the `retro.actions:` key prefix and `retro.action-closure` under `retro.action-closures:`. Every read validates the owned records and returns valid or verified-empty, reports entry-level malformations in band, and propagates torn/unknown state identities. Writes are validated at the boundary and appended under a caller-supplied fence token carrying the declared `retro-action-registry` namespace; a wrong kind, payload schema, identity, field type, or closed-vocabulary value refuses `state.store.unknown` with `not_landed`. The boundary is declared once through the reusable artifact-boundary factory, the delivered retro-registry boundary's "exactly three" declaration is untouched, and the doctor state check reads both boundaries write-free. The registry contract is in [Retro Action Registry](feature-retro-action-registry.md).

### Evidence sidecar consumer

The retro evidence sidecar is a separate artifact family, not a state record kind. It lives in the state directory beside the delivery store but outside its ledger, header, index, fence, and documents, so no state-port write path addresses it and the store's salvage or repair operations cannot mask evidence tampering. Its own collector fence serializes appends; its own store-managed key artifact (`chain-key.retro.<workspace>.json`) backs the HMAC-SHA-256 chain. The sidecar consumer composes an injected runtime edge rather than the public state port. Its contract is in [Retro Evidence Pipeline](feature-retro-pipeline.md).

### Verify-change consumer

Verify change is a read-only consumer of the state layer. It reads the registry's per-change transition history through a presence-tolerant verified read: the store is verified first, an absent store or an absent per-change record is explicit no-evidence (`present: false`), and a torn, schema-mismatched, or corrupt-payload read remains the classified `state.*` failure. The read acquires no fence and writes nothing.

The derived `phase-state.<REF>.json` projection is not evidence for verification: verify folds the verified ledger directly, so a stale or missing projection cannot change the verdict. Verification never mutates the ledger, the header, the index, or a derived document. Its consumer contract is in [verify change and exit taxonomy](feature-verify-change-and-exit-taxonomy.md).

### Doctor consumer

The `doctor` diagnostic is a read-only consumer of the state layer through the same verified provider-ledger read the engine and status use. One verified read per run serves both the provider check's park/announcement fold and the state check's store verdict; when the retro read is composed, the state check additionally verifies the retro registry through its validated boundary and contributes a `retro-registry` verdict, and when the action read is composed it contributes the sibling `action-registry` verdict from the same check. The fold applies read-time expiry and never treats the persisted `provider-parks.json` projection as truth. Doctor acquires no fence, appends no record, replaces no derived document, and never repairs, salvages, migrates, or clears a park.

Store failures become classified diagnostic evidence rather than a command abort. A torn store, schema mismatch, permission failure, or undeclared record kind fails the state check with the delivered remediation guidance as its fix hint; a store read failure outside those classifications makes the state check `unreachable`, and an unreadable provider fold makes the provider check `unreachable` with `state-unreadable` — never a "no parks" claim. The state contract is specified in [Doctor](feature-doctor.md).

## Technical Architecture & Codebase Map

- `packages/core/src/contracts/state.ts` — driver-neutral vocabulary: identity, record envelope, salvage record and salvage evidence, artifact-boundary declarations, store-managed artifact read/get-or-create requests and results, fence handle, evidence, failure, and the single `STATE_SCHEMA_VERSION` home. Types and data only.
- `packages/core/src/contracts/audit.ts` — audit record kinds, payload schemas, store-scoped key, field sets, outcome vocabulary, identity-variable naming, chain anchor, and the two-kind artifact-boundary declaration. Types and data only.
- `packages/core/src/contracts/retro.ts` — retro level declarations, evidence record shape and payload schemas, chain constants and key artifact naming, registry kinds and boundary declaration, collect/report/export types, and the data-only sidecar/registry ports. Types and data only.
- `packages/core/src/contracts/action.ts` — the retro action-registry vocabulary: the two record kinds and payload schemas, the `retro.actions:`/`retro.action-closures:` key prefixes, the boundary declaration and fence namespace, the filing contract and closed verb vocabulary, the aging basis and thresholds, the closure routes and planes, the improvement WIP limit, the board actions row, and the data-only registry port. Types and data only.
- `packages/core/src/contracts/error-table.ts` — the `state` domain kind and nine exact-code rows.
- `packages/core/src/contracts/economics.ts` — economics record kinds, payload schemas, per-delivery key prefix, sourced-signal vocabulary, view fields, refusal-evidence declarations, and the injected resume/policy port shapes. Types and data only.
- `packages/core/src/state/economics.ts` — the `economics.restart` and `economics.budget-exhaustion` ledger following the commit-telemetry pattern: per-delivery key, fenced verified appends, duplicate `(run, ordinal)` replay no-op, one terminal record per delivery, verified reads, and torn/unknown classification; no projection document.
- `packages/core/src/state/index.ts` — the facade over injected identity and the injected runtime edge; the only public factory that accepts a driver kind; implements the store-managed artifact read/get-or-create capability and the fence, including the acquire-time stale recovery with its removal-time re-read and the transient recovery mutex.
- `packages/core/src/state/registry.ts` — registry records over the state port, including the presence-tolerant verified transition read (`readChangeTransitionsTolerant`) and the pure fold; no runtime API.
- `packages/core/src/state/closeout.ts` — the `closeout.operation` ledger: store-scoped key, verified history read, append with post-append coverage verification, record validation, and the first-terminal fold; no runtime API.
- `packages/core/src/state/commit-telemetry.ts` — the `commit.telemetry` ledger: store-scoped key, fenced append, verified history read, payload validation, and no projection; no runtime API.
- `packages/core/src/state/owner-gate-sla.ts` — the `owner-gate.decision` ledger: store-scoped key, presence-tolerant verified history read, validated payloads, idempotent fenced append, and post-append coverage verification; no runtime API.
- `packages/core/src/state/blockers.ts` — the `blocker.question` and `blocker.answer` ledger: one boundary declaration for both kinds, store-scoped keys, verified read with derived closure and duplicate detection, and fenced appends with validated payloads and post-append coverage verification; no runtime API.
- `packages/core/src/contracts/coordinator.ts` — the coordinator record kinds, six payload schemas, coordinator-scoped key prefixes, closed vocabularies, bounds, observation types, and process-port capability vocabulary. Types and data only.
- `packages/core/src/state/coordinator.ts` — the six-kind coordinator ledger: boundary declaration, coordinator-scoped key derivation, verified reads and ledger-sequence folds, contiguous-ordinal classification, and non-claim fenced appends with post-append coverage verification; no runtime API.
- `packages/core/src/state/audit.ts` — the audit consumer: reservation-first two-phase append, keyed chain computation and verification, chaining-key read/ensure, orphan detection, and the bounded filtered read surface; composes the public port only.
- `packages/core/src/contracts/harness-telemetry.ts` — the neutral telemetry vocabulary: record kind, the two payload schema identifiers, store-scoped key prefixes, token classes, warning reasons, caps, and payload types. Types and data only.
- `packages/core/src/state/harness-telemetry.ts` — the `harness.telemetry` ledger: store-scoped key derivation, fenced verified append, payload validation, and group-scoped idempotent history read; no runtime API.
- `packages/core/src/contracts/telemetry.ts` — the telemetry v2 vocabulary: the `delivery.telemetry.storage.v1` storage identity and re-read migration rule, the step and baseline record kinds/schema ids/key prefixes, the five attribution dimensions, the reading-basis and reconciliation-verdict vocabularies, the `0.02` tolerance, the additive warning reasons, and the session combination rule. Types and data only.
- `packages/core/src/state/telemetry.ts` — the telemetry v2 families: step and baseline key derivation, fenced verified appends, strict payload validation classifying damage as `state.store.torn`, session-close baseline capture, the version-declared re-read readers, and the verified multi-family read; no runtime API.
- `packages/core/src/state/spend-reads.ts` — the spend read consumer: one classified, verified, ref-scoped read composing all three telemetry families and the transition history over the public port; no write, fence, salvage, harness, session, or provider member.
- `packages/core/src/state/retro-registry.ts` — the retro registry consumer: boundary-validated reads, level/trigger/run parsing, fenced validated appends, and the additive idempotent seed; composes the public port only.
- `packages/core/src/state/retro-sidecar.ts` — the evidence sidecar consumer: collector-fenced single and batched appends, key creation/read, canonical content, chain verification, and entry-level malformation classification over the injected sidecar I/O; no state-port composition.
- `packages/core/src/state/action-registry.ts` — the action registry consumer: boundary-validated reads with entry-level malformation in band, fenced validated appends under the `retro-action-registry` namespace, and the data-only registry port; composes the public port only.
- `packages/core/src/domain/verify-change.ts` — pure verify classification over parsed documents and folded transition records; no state access itself.
- `packages/core/src/contracts/state-service.ts` — the `state.protocol.v1` vocabulary: the version and offered ranks, the frame bound and length-prefix width, the snapshot cadence, the operation and refusal-reason sets, the hello and request/response/refusal frame shapes, the pinned read and fold shapes, the snapshot, telemetry, status, migration-marker and lock-record types, the composition file names, and the injected service edge, connection and transport ports. Types and data only.
- `packages/core/src/state/service/protocol.ts` — the length-prefixed JSON codec, the hello negotiation by version rank, and the frame bound refusal. Pure.
- `packages/core/src/state/service/engine.ts` — the in-memory shard over the delivered record body: verified load, pinned read, in-memory sequence and checksum assignment, replay table, snapshot projection, and the workflow, queue, lease and park folds. Pure and I/O-free.
- `packages/core/src/state/service/wal.ts` — the group-commit writer over the injected edge: one positioned write of the whole batch, one fsync, the tail settle and tear classification, the atomic snapshot write and the migration identity. No runtime API.
- `packages/core/src/state/service/lock.ts` — the liveness-first single-instance lock record and its acquisition, stale replacement and release. No runtime API.
- `packages/core/src/state/service/server.ts` — the request router: per-connection hello, monotone request ids, the read, records, append, batch, fence, artifact, document, admin, status, stats, verify and fold actions, the gating-write identity audit, and the telemetry fold. Runtime-neutral.
- `packages/core/src/state/service/client.ts` — the service-backed `StateStorePort`, the refusal-to-identity mapping, the composition decision and the offline warning lines. Composes the injected client transport only.
- `packages/core/src/app/state-service-supervisor.ts` — the pure unit renderer: `Type=simple`, `ExecStart=<binary> state service start --foreground`, `Restart=on-failure`, `KillMode=process`, no `PartOf`, and the explicit state-directory environment binding.
- `packages/adapters/src/service/node-service-edge.ts` — the runtime edge for the service: exclusive create, positioned write, fsync, tail read, truncate, atomic `0600` snapshot rename, `0600` append, directory-mode verify, process liveness and signalling. The only runtime-API location for the service path.
- `packages/adapters/src/service/transport.ts` — the local-only Unix socket transport: bind only inside the verified 0700 root, `0600` on the socket, a path outside the root refused, and no TCP or abstract namespace.
- `packages/cli/src/commands/state-service.ts` — the `state service` handlers and their human renderers.
- `packages/cli/src/service-main.ts` — the resident service composition: lock, migrate-on-start, shard load, socket serve, snapshot on stop, telemetry and audit appends, and the `start`/`stop`/`status`/`stats`/`migrate` runtime.
- `packages/core/src/state/ledger.ts` — framing, FNV-1a 64-bit payload checksum, terminal completeness, sequence continuity, schema-version verification, and the pure tear-topology/salvage-record helpers. Pure.
- `packages/core/src/state/artifact-boundary.ts` — the reusable validated artifact-boundary factory (declared kinds, payload schemas, identities, closed vocabularies; four verdicts; write refusal); composes the public port only.
- `packages/core/src/state/storage-error.ts` — runtime-neutral storage-failure classification shared by the facade and the driver edge (the distinguishable ENOSPC-family exhaustion form).
- `packages/core/src/state/edge.ts` — the runtime-edge interface and the named fault points. Types only.
- `packages/core/src/state/driver/runtime-edge.ts` — the only location of runtime APIs: filesystem, permissions, the Windows owner-identity environment read, injected clock, cryptographic `randomHex`, and the built-in SQLite binding.
- `packages/core/src/state/driver/strategy.ts` — the two read strategies over verified records.

### Runtime support matrix (TDR-0004)

| Runtime | `bun:sqlite` | `node:sqlite` | Selected binding | `sqlite` kind |
|---|---|---|---|---|
| Bun 1.4.4 | available | available | `bun:sqlite` | supported |
| Node 24.11.1 | unavailable | available (experimental warning) | `node:sqlite` | supported |
| Runtime without either built-in | unavailable | unavailable | none | explicitly unsupported; `jsonl` unaffected |

The binding is acquired synchronously in the runtime edge (`bun:sqlite` then `node:sqlite`). No third-party dependency is added; the `jsonl` kind and the ledger format never depend on a binding.

### Windows platform contract

The permission contract is one port contract with two platform mechanisms:

- On POSIX the exact bits `0700` (directory) and `0600` (file) are applied after creation and verified on open.
- On Windows an equivalent ACL restricted to the current user is applied at creation (`icacls` with inheritance removed and an explicit current-user grant) and verified on open; a foreign grant or a failed application fails `state.permission.denied`.

Linux CI cannot verify the Windows half. The task suite records an explicit platform conditional with the owner-environment dependency (spec OQ-2); no Linux run claims Windows verification. The current user is resolved at the driver edge from `USERNAME ?? USER`; this is the only state-tier environment read and is an allowlisted `configuration-environment-source` in the secret-read boundary. Both platform branches are selected by the injected platform value on `StateRuntimeEdge`, never by an ambient platform probe in the state tier.

### Evidence model

Every read returns an evidence verdict: the verification classes performed, the record count, and an explicit verified-empty marker for an absent store. Index rebuild reports appear only when a rebuild occurred; repair, salvage, and recovery reports are returned by their operations and only when they ran. Salvage evidence names the truncation offset, the quarantine path and extent, and record counts. Evidence names store paths, record positions, and counts — never payload content, checksum bytes, or ambient data.

### Boundaries

The state tier imports `./contracts` and its own modules only; runtime APIs appear only in the driver edge. Adapters may not import the state subpath; surfaces may. The public port exposes no driver discriminant, and call-site code never branches on a driver kind.

## Quality Assurance Strategy

The state layer is exercised through automated `bun:test` suites; its command surface (`state repair`, `migrate`, `apply`, `verify` and `state service`) is exercised at the CLI tier rather than as an end-to-end journey. The enduring coverage map is in the [state layer test specification](../../quality/test-specs/test-spec-state-layer.md).

| Level | Suites | Scope |
|---|---|---|
| Pure unit | `tests/behaviour/state-ledger.test.ts`, `tests/behaviour/state-evidence.test.ts` (pure half), `tests/structure/state-contract.test.ts` | Framing, checksum, terminal completeness, sequence continuity, schema verification, tear topology, evidence phrasing, and data-only contract shape |
| Integration over a temporary store | `tests/behaviour/state-conformance.test.ts`, `state-torn`, `state-unknown`, `state-evidence`, `state-keys`, `state-fence`, `state-permissions`, `state-atomic-replace`, `state-boundary-validation`, `state-salvage`, `state-salvage-invariants`, `state-storage-exhausted`, `state-index`, `state-index-post-salvage`, `state-artifact-boundary`, `state-error-classification`, `phase-registry`, `board-records`, `board-defaults` | Both driver kinds, all corruption and unknown classes, verified-empty, falsy exactness, fences, atomic replace, artifact boundaries, salvage with quarantine, post-salvage rebuild, fail-closed exhaustion, the registry consumer, and the owner-gate decision ledger (exactly-one-record idempotency, replay no-op, torn history) |
| Integration over a temporary store | `tests/behaviour/state-conformance.test.ts`, `state-torn`, `state-unknown`, `state-evidence`, `state-keys`, `state-fence`, `state-permissions`, `state-atomic-replace`, `state-boundary-validation`, `state-salvage`, `state-salvage-invariants`, `state-storage-exhausted`, `state-index`, `state-index-post-salvage`, `state-artifact-boundary`, `state-error-classification`, `phase-registry`, `board-records`, `board-defaults`, `blockers-records`, `blockers-record-integrity` | Both driver kinds, all corruption and unknown classes, verified-empty, falsy exactness, fences, atomic replace, artifact boundaries, salvage with quarantine, post-salvage rebuild, fail-closed exhaustion, the registry consumer, the owner-gate decision ledger (exactly-one-record idempotency, replay no-op, torn history), and the blocker question/answer ledger (derived closure, duplicate and coverage failures, resume-projection consistency, undeclared vocabulary) |
| Audit consumer over a temporary store | `tests/behaviour/audit-ledger`, `audit-outcomes`, `audit-timestamp`, `audit-identity`, `audit-write-failure`, `audit-ordinal-gap`, `audit-reservation-orphan`, `audit-reservation-failure`, `audit-malformed`, `audit-chain*`, `audit-key-artifact`, `audit-key-exclusion`, `audit-key-open-failures`, `audit-chain-cross-process`, `audit-read*`, `audit-rebuild-orphan`, `audit-redaction`, `audit-scenario-m1-23`, `audit-salvage-reservation` | Two-phase append under one fence, durable ordinal and skipped-ordinal findings, both-kind keyed chain and mutations, key-artifact creation/permissions/reuse/open failures, cross-process continuity, salvage continuity, bounded filtered reads, and redaction. The audit contract is in [Command Audit Ledger](feature-audit-ledger.md). |
| Retro consumer over a temporary store | `tests/behaviour/retro-registry`, `retro-sidecar-append`, `retro-chain*`, `retro-key-artifact`, `retro-malformed` | Three-kind boundary validation and the additive seed, collector-fenced single and batched appends with one-read/one-append batch counts, permissions, keyed chain verification and mutations, key open failures and cross-process continuity, and entry-level malformation preservation. The retro contract is in [Retro Evidence Pipeline](feature-retro-pipeline.md). |
| Action registry over a temporary store | `tests/behaviour/action-store-boundary` | Two-kind boundary validation, valid/verified-empty verdicts with entry-level malformation in band, the `retro-action-registry` fence namespace, and write refusal for a nonconforming payload. The consumer contract is in [Retro Action Registry](feature-retro-action-registry.md). |
| Spend consumer over a temporary store | `tests/behaviour/spend-read-contract`, `spend-absent`, `spend-store-damage`, `spend-readonly` | Ref-scoped verified reads over all three telemetry families and transition history, explicit verified-empty evidence, each delivered `state.*` damage projection, and the read-only byte-snapshot proof. The spend contract is in [Spend Read Side](feature-spend.md). |
| Telemetry v2 storage over a temporary store | `tests/behaviour/telemetry-storage-migration`, `telemetry-storage-damage`, `telemetry-storage-growth`, `telemetry-storage-coexistence` | Version-declared re-read migration equality, the `state.*` damage identities for torn and unsupported-version records, linear per-step and per-session growth, and the v2 and closeout planes coexisting without loss. The record contract is in [Harness Telemetry v2](feature-telemetry-v2.md). |
| Economics consumer over a temporary store | `tests/behaviour/economics-restart-record`, `economics-restart-durability`, `economics-budget-exhaustion`, `economics-budget-path-parity`, `economics-exhaustion-record`, `economics-budget-failclosed`, `economics-view` | Fenced verified restart appends with contiguous ordinals, duplicate replay no-op, fresh-handle durability, one terminal exhaustion record per delivery, fail-closed unevaluable state, and the read-only per-delivery fold. The consumer contract is in [Session Lifecycle Economics](feature-session-lifecycle-economics.md). |
| Contract | `tests/checks/error-table-sync.test.ts`, `tests/structure/error-table.test.ts`, `tests/structure/audit-contract.test.ts` | Machine ↔ documented table parity in both directions, row shape, non-vacuity mutations, and the exact audit kind/schema/key/field declaration. |
| Resident service over an injected in-memory edge | `tests/behaviour/state-service-protocol`, `state-service-snapshot`, `state-service-read-latency`, `state-service-concurrency`, `state-service-write-ack`, `state-service-restart`, `state-service-audit`, `state-service-process`, `state-service-telemetry`, `state-service-socket`, `state-service-lane-independence`, `state-service-fallback`, `state-service-routing`, `state-service-crash-idempotency`, `state-service-migration`, `state-service-folds` | Hello negotiation and version refusal, the pinned-sequence read and its refusal, the 50,000-record read p99 and the group-commit acknowledgement p99 under twenty concurrent clients, snapshot-bounded restart, the contiguous sequence and checksum after service writes, the single-instance lock and the `KillMode=process` unit, the five telemetry facts, the `0600`-in-`0700` socket and the outside-root refusal, the with-and-without-service composition with one warning and the `state.service.unavailable` refusal, routing with no file fence, replay that lands nothing, idempotent and resumable migration, and the four folds at the pinned sequence. |
| Current truth | `tests/behaviour/state-service-spec-current-truth.test.ts` | The state-layer page, the resident-daemon page, the non-functional index and the `state` command reference name the service, the protocol, the WAL, the snapshot, group commit, the fallback and the telemetry, and none asserts per-read whole-ledger verification. |
| Structure and boundaries | `tests/structure/state-imports.test.ts`, `state-scope.test.ts`, `projects-state-scope-policy.test.ts`, `tests/behaviour/prior-identity-state-fallback.test.ts`, `audit-imports.test.ts`, `audit-surface.test.ts`, `tests/checks/packed-state.test.ts`, `tests/boundaries/**` | Import confinement, runtime-API placement, consumer scope, the absence of an audit command or unbounded dump export, the packed `core/state` subpath, the one host-root rule and its composition predicate (a single home-plus-directory helper, one `<PREFIX>_STATE_DIR` read, no prior-prefix override read), and the prior-root selection over injected existence facts with one effective root and no second root |

Fault injection is a fixture contract: `tests/fixtures/state/harness.ts` supplies `createTestEdge`, which records every named `StateEdgeFaultPoint` that was raised so a mistyped point fails loudly. `arm` raises the generic fault (a non-exhaustion write error, classified `state.write.failed`); `armExhaustion` is the opt-in form that raises the distinguishable storage-exhaustion form classified `state.storage.exhausted` and is applied only at the pre-commit write points. Every store lives under a per-test temporary root, and the live tree and user state directory are never touched. SQLite-backed cases skip explicitly when no built-in binding exists, and a skip is never recorded as a pass. POSIX permission assertions are hard gates; Windows ACL behavior stays platform-conditional and is not claimed by a Linux run.

## Operational Notes

- Store format evolution requires a new state schema version and the classified `state.schema.mismatch` path; readers never reinterpret a store from another version.
- Retention is forever, including quarantine artifacts, the audit record kinds, the chaining-key artifacts, the retro registry kinds, the action registry kinds, the evidence sidecar, the swept closeout lane-log directories, and the ceremony run/step records with their artifact family. There is no prune, delete, compaction, or scheduled-expiry surface; provider parks become inactive by read-time expiry, but their records remain, closeout operation records accumulate append-only per merge, owner-gate decision records accumulate one per default-applied gate, audit reservations plus invocation records accumulate two per audited invocation, economics restart records accumulate one per admitted restart with one terminal exhaustion record per delivery, loop session records accumulate one per acquisition and per state change while loop stop records accumulate one per transition, steering records accumulate one message per filing with at most one outcome and one completion per note, and the retro sidecar and registry accumulate evidence and run records per collection. Only two explicit operations remove ledger bytes: terminal-tail repair discards the truncated tail and reports its extent, while guided salvage quarantines the removed bytes and appends a classified record. Losing the chaining-key artifact prevents verification and continuation for subsequently appended records; key rotation, escrow, and backup/restore are outside the current contract.- The state schema version is carried by the header and by every record; a store artifact without a version is an integrity failure.

## Related

- [Result contract and error table](feature-result-contract.md) — the `state` and `lint` rows and the binding sync check.
- [Installable artifact and install lifecycle](feature-install-lifecycle.md) — the installed artifact's read-only state-format compatibility check over the ledger header, and the preserved `state.schema.mismatch` hard gate.
- [State layer test specification](../../quality/test-specs/test-spec-state-layer.md) — the enduring test-level map, fault-injection contract, and platform conditionals.
- [PM-notes lint and phase transitions](feature-pm-notes-lint-and-phase-transitions.md) — the delivery registry consumer, its record vocabulary, and the derived projection.
- [Provider engine](feature-provider-engine.md) — the provider park and announcement record kinds, read-time expiry, and the `provider-parks.json` fold.
- [Closeout transaction](feature-closeout.md) — the `closeout.operation` record kind, terminal-outcome reuse, and failed-outcome retry.
- [Change capsule](feature-capsule.md) — the file-based `events.jsonl` stream and `candidates/` layout that are deliberately outside the state ledger; no capsule record kind and no schema-version bump.
- [Commit primitive](feature-commit-primitive.md) — the `commit.telemetry` record kind, non-gating emission, and the durable evidence convergence reads.
- [Status digest](feature-status-digest.md) — the read-only verified park-fold consumer.
- [Queue ready](feature-queue-ready.md) — the read-only ready-set consumer of the verified park fold.
- [Doctor](feature-doctor.md) — the read-only diagnostic consumer that shares one verified provider-ledger read between its provider and state checks.
- [Owner-gate SLA](feature-owner-gate-sla.md) — the `owner-gate.decision` default-application ledger and the board consumer.
- [Typed blocker and question channel](feature-blockers.md) — the `blocker.question` and `blocker.answer` records, their derived closure, and the read-only digest and brief consumers.
- [Command audit ledger](feature-audit-ledger.md) — the reservation/invocation record kinds, the keyed chain and its store-managed key artifact, and the bounded read surface.
- [Retro evidence pipeline](feature-retro-pipeline.md) — the retro registry's three record kinds, the independent evidence sidecar, and the doctor state-store visibility.
- [Retro action registry](feature-retro-action-registry.md) — the sibling two-kind action boundary, derived aging and closure reads, and the `action-registry` doctor verdict.
- [Spend read side](feature-spend.md) — the verified read-only consumer over all three telemetry families and transition history.
- [Cost Join and `spend change`](feature-cost-join.md) — the pure `runId` join over the same verified telemetry read and the change-folder capsule.
- [Typed Open-Items Store](feature-open-items-store.md) and [Change Write Transaction](feature-change-write-transaction.md) — the committed change-folder working state and the host-local per-change lock this layer holds.
- [Harness Telemetry v2](feature-telemetry-v2.md) — the per-step and session-baseline record kinds, their storage identity and re-read migration, and the reading bases.
- [Verify change and exit taxonomy](feature-verify-change-and-exit-taxonomy.md) — the read-only verification consumer and the delivery-result exit taxonomy.
- [Session lifecycle economics](feature-session-lifecycle-economics.md) — the `economics.restart` and `economics.budget-exhaustion` record kinds and the per-delivery economics fold.
- [Scheduling engine](feature-scheduling-engine.md) — the six `queue.*` record kinds, the derived queue graph, and the claim/release/removal ledgers over this port.
- [Resident dispatch daemon](feature-resident-daemon.md) — the seven additive daemon and external-effect record kinds, the daemon lock artifact, and the DM-18 redrive detection.
- [Coordinator supervision](feature-coordinator-supervision.md) — the six coordinator record kinds, the append-only instance lease, and the per-epoch restart fold.
- [Loop supervision](feature-loop-supervision.md) — the two loop record kinds, the identity-scoped durable stop, and the loop session re-find.
- [Ceremony runner](feature-ceremony-runner.md) — the `ceremony.run` and `ceremony.step` record kinds, the derived run folds, and the per-run artifact family.
- [Steer](feature-steer.md) — the `steering.message`, `steering.outcome`, and `steering.completion` record kinds, the derived note lifecycle, and the read-only phase-fold and blocker-ledger consumers.
- [Monorepo scaffold and toolchain](feature-monorepo-scaffold-toolchain.md) — tier and runtime-API boundaries.
- [Branding seam](feature-branding-seam.md) — `stateDirectoryName` is consumed as an injected parameter, never imported here.
- [TDR-0090 resident state service architecture](../../decisions/TDR-0090-resident-state-service-architecture.md) — the resident service architecture record, its durability classes, and its GH-489 erratum for the six-field WAL and the sidecar migration identity.
- [ADR-0003](../../decisions/ADR-0003-oss-monorepo-structure.md), [TDR-0004](../../decisions/TDR-0004-state-storage-engine.md).

## Merge-domain record kinds

Three additive record kinds join `delivery.state.v1` with no schema-version bump:

| Kind | Payload schema | Writer | Consumer |
|---|---|---|---|
| `merge.gate-verification` | `delivery.merge.gate-verification.v1` | Each full merge evaluation: `verify gates` over the battery and `merge --dry-run` over the merge-applicable set | The merge freshness envelope and probe |
| `merge.waiver` | `delivery.merge.waiver.v1` | The merge transaction on an authorized override, before any landing mutation | Merge authorization, the board's waiver-kind mapping, audit reads |
| `merge.transaction` | `delivery.merge.transaction.v1` | The merge transaction at landing, and at a convergence replay (a recorded `merged` transaction appends none) | Landing verification on re-run, closeout readiness, audit reads |

Every append is fenced and verified post-append; a wrong kind, malformed
payload, or schema-incompatible record under a merge prefix is classified and
never served as truth. The merge ledger verifies its own landed record by the
appended sequence plus payload identity, and does not compare a global record
count, so a concurrent foreign append cannot report a correct append as
`state.store.torn`; a genuinely absent own record still refuses. The
`merge.transaction` record accepts the additive optional `deliveryRequest`
provider entity id, and a record without it stays valid. Existing record kinds,
reads, and boundaries are untouched. See
[Merge and Verify Deploy](feature-merge-verify-deploy.md).

## Harness telemetry record kinds

The additive telemetry record kinds live in the existing state schema, each under
its own store-scoped key prefix. The closeout kind carries two payload schemas;
the two v2 kinds declare the storage identity `delivery.telemetry.storage.v1` and
migrate by re-reading the versioned source.

| Kind | Payload schema | Store-scoped key | Writer / reader |
|---|---|---|---|
| `harness.telemetry` (session group) | `delivery.harness.telemetry.v1` | `harness.telemetry:<workItemRef>` | Closeout capture; the spend fold |
| `harness.telemetry` (capture outcome) | `delivery.harness.telemetry.capture.v1` | `harness-telemetry-capture:<workItemRef>:<runId>` | Closeout capture; the spend fold's run-identity and degradation inputs |
| `harness.telemetry.step` | `delivery.harness.telemetry.step.v1` | `harness.telemetry.step:<workItemRef>` | opencode stream ingest; the spend fold |
| `harness.telemetry.baseline` | `delivery.harness.telemetry.baseline.v1` | `harness.telemetry.baseline:<workItemRef>` | Stream-close baseline capture; the spend fold's reconciliation |

Every append is fenced and verified post-append; a malformed, wrong-kind, or
unsupported-version record under a telemetry prefix is classified and never
served as truth. See [Harness Telemetry v2](feature-telemetry-v2.md) and
[Harness Adapters](feature-harness-adapters.md).

## Economics record kinds

Two additive record kinds join `delivery.state.v1` under the per-delivery key
`economics/<workItemRef>` with no schema-version bump. They follow the
`commit.telemetry` additive-record pattern.

| Kind | Payload schema | Writer | Consumer |
|---|---|---|---|
| `economics.restart` | `delivery.economics.restart.v1` | The resume economics path, once per admitted restart, before reporting success | The restart-budget fold, the per-delivery economics view, and the refusal history reference |
| `economics.budget-exhaustion` | `delivery.economics.exhaustion.v1` | The first refusal that observes exhaustion, once per delivery; later refusals re-read it | The terminal state consumed by queue marking, typed-question, daemon, and status data surfaces |

A restart record carries the work item, run, session identity, ordinal, a
classified restart reason, optional re-pay token classes, optional observed
unique-progress tokens, and recorded time. A replay of the same `(run, ordinal)`
appends nothing. The terminal record carries the reason
`dispatch.restart-budget-exceeded`, the restart count, the resolvable history
reference, `terminal: true`, the declared option pair, and recorded time. Every
append uses a fresh fence and a post-append verified read. A duplicate or gapped
ordinal, a second terminal record, a malformed payload, or an unknown kind under
the delivery key classifies as `state.store.torn` or `state.store.unknown`,
never a fabricated count. See
[Session Lifecycle Economics](feature-session-lifecycle-economics.md).

## Scheduling-engine record kinds

Six additive record kinds and one derived document join `delivery.state.v1`
with no schema-version bump, migration, backfill, or compatibility path.

| Kind | Payload schema | Store-scoped key | Writer | Consumer |
|---|---|---|---|---|
| `queue.entry` | `delivery.queue.entry.v1` | `queue.entries:<REF>` | `queue add`, `queue prioritize`, under the state fence | The graph fold, precedence, claim |
| `queue.dependency` | `delivery.queue.dependency.v1` | `queue.deps:<REF>` | `queue add --dep`, `queue dep`, under the state fence | The graph fold, readiness, deploy gating |
| `queue.lease` | `delivery.queue.lease.v1` | `queue.leases:<repoKey>` for the operator and daemon `repo-exclusive` lease; `queue.leases:<repoKey>#<ref>` for a dispatch lane's `worktree` lease | Claim, renewal, release, and stale takeover; the dispatch lane claim, renewal, and release | Readiness `repo-free` (free lane slots), the claim pipeline, the lane fold |
| `queue.park` | `delivery.queue.park.v1` | `queue.parks:<REF>` | `queue release --park` for the five operator causes (including its compensating withdrawal), the mutating park pass and park recovery, the resident daemon's peak-window watch and resume records, the `supervise` battery's `liveness-stall` park, and removal's park withdrawal | The park pass, precedence, the lane fold, the peak-pause episode projection |
| `queue.incident` | `delivery.queue.incident.v1` | `queue.incidents:<REF or repoKey>` | Stale takeover and park auto-recovery | Incident history evidence |
| `queue.removal` | `delivery.queue.removal.v1` | `queue.removals:<REF>` | `queue remove`, the closeout `landed` hook, and `queue reconcile`, under the state fence | The graph fold's append-position presence rule |
| Derived queue graph | `delivery.queue.graph.v1` | `queue-graph.json` | Every intent mutation, under the same fence | Diagnostics and tests; never served as truth |

Every `queue.park` record carries `clearObservedAt` and `recoveryState` from
its first write; the durable clear-observed marker is another record of that
same kind, not a separate kind. The release+park path appends the park first
and, when the lease-release append fails, appends a compensating `queue.park`
record with `recoveryState: released` for the same ref, so the fold observes no
active park while the lease remains held. The lease kind carries the closed
operation set `{acquired, renewed, released, taken-over}`, the implemented scope
set `{repo-exclusive, worktree}`, and the always-recorded takeover evidence. The incident kind
carries the closed type set `{park-auto-recovery, lease-stale-takeover}` and
bounded `{key, value}` evidence pairs, never free-form prose. The removal kind
carries the closed reason set `{landed, abandoned, superseded, reconciled}` and
decides presence by ledger append position: an entry is absent from the fold
when its latest `queue.removal` append is later than its latest `queue.entry`
append, and a re-declaration restores it, with no record deleted or rewritten.

An identical replay appends nothing, the latest record per identity governs,
and a wrong kind, malformed payload, duplicate acquisition,
schema-incompatible record, or two concurrently active `parked` records for one
ref under a queue prefix classifies as `state.store.torn` or
`state.schema.mismatch`, never a fabricated entry, holder, park, or zero. The
two-active-park case fails closed at the verified park read instead of letting
latest-record-wins fabricate a single park. A store that has never seen a queue
record reads verified-empty.

The queue ledgers are orchestrated in the app tier
(`packages/core/src/app/queue.ts`) over the injected state port; the state tier
remains contract-only. See [Scheduling Engine](feature-scheduling-engine.md).

The dispatch lane's sync family is an append-only state record family beside the
queue ledgers: kind `dispatch.lane-sync`, payload schema
`delivery.dispatch.lane-sync.v1`, per-work-item key `dispatch.lane-syncs:<ref>`,
written under the store fence by the prompt-required `sync <ref>` command and read
by the dispatch operator surface and the admission check. It joins the append-only
set with no schema-version bump and no derived document, carries identifiers, refs,
and full-hex SHAs only within 1024 UTF-8 bytes, and is never rewritten; a re-entry
adds at most one record per corrected attempt. See
[Dispatch Engine](feature-dispatch-engine.md).

The seat-binding verification family is the sibling append-only family: kind
`dispatch.seat-binding`, payload schema `delivery.dispatch.seat-binding.v1`,
store-scoped key `dispatch.seat-binding:<ref>`, appended by the dispatch engine at
a lane's qualifying verification write moments, read by the `lanes` projection as
the newest record per lane, and compared against by the verification's own
append-on-change rule. It is a state-layer record kind and not an
event-taxonomy topic or kind. A record carries the ref, repository, attempt, the
nomination, the pass instant, `basis: recorded`, the bounded per-group entries with
their closed verdict, the whole pass's per-verdict counts, the counted `truncation`
of the entries the payload does not carry (the 64-entry bound or the 16 KiB payload
bound, whichever binds first), the additive counted `sessionCap` `{cap, kept,
omitted}` disclosure present only when at least one session's group set was capped,
and the additive counted `walkTruncation` `{bound, read, omitted}` disclosure
present only when the identity-only walk reached its declared 1,024-session bound;
the counted disclosures are independent and one record can carry more than one.
Each entry is one `(session, agent, recorded model)` group with the seat and binding
the recorded agent resolves to; the fold over the family yields exactly one verdict per
`(attempt, session, agent)` divergence identity, which is coarser than the group.
Strings are bounded at 200 bytes, entries at 64, the payload at 16 KiB, and the
payload carries no prompt, transcript, tool output, credential, or account figure.
Appends are fenced, append-on-change over the newest record for the attempt, and
verified by a post-append re-read; a wrong kind, a malformed payload, or a count
mismatch is `state.store.torn`, never a zeroed verification. There is no
schema-version bump, migration, backfill, or derived document, and a pre-change
store reads unchanged. See [Dispatch Engine](feature-dispatch-engine.md#seat-binding-verification-record).

## Coordinator record kinds

Six additive record kinds join `delivery.state.v1` with no schema-version bump,
migration, or derived projection. They are validated by a coordinator boundary
and folded by ledger sequence; `recordedAt` is descriptive only, except as the
lease-age anchor.

| Kind | Payload schema | Store-scoped key | Writer | Consumer |
|---|---|---|---|---|
| `coordinator.iteration` | `delivery.coordinator.iteration.v1` | `coordinator.iterations:<coordinatorId>` | A recorded lifecycle decision or expectation | The last-decision fold and the active expectation |
| `coordinator.restart` | `delivery.coordinator.restart.v1` | `coordinator/<coordinatorId>` | One admitted restart ordinal in a budget epoch | The per-epoch restart admission fold |
| `coordinator.stuck` | `delivery.coordinator.stuck.v1` | `coordinator.stuck:<coordinatorId>` | One `verdict` phase and, for `stuck`, one `outcome` phase | The persisted stuck and tick verdicts |
| `coordinator.exhaustion` | `delivery.coordinator.exhaustion.v1` | `coordinator.exhaustion:<coordinatorId>` | The single terminal escalation receipt per epoch | The escalation state and question id |
| `coordinator.wake` | `delivery.coordinator.wake.v1` | `coordinator.wake:<coordinatorId>` | One successful wake per question lifetime | One-wake-per-question dedupe and the last-wake view |
| `coordinator.fence` | `delivery.coordinator.fence.v1` | `coordinator.fence:<coordinatorId>` | One instance-lease action carrying the durable `budgetEpochId` | The instance-lease fold, the status instance view, and the current budget epoch |

The lease carrier is the durable budget-epoch source: the latest non-null
`budgetEpochId` on a `coordinator.fence` record is the current epoch, so a
`start --fresh-budget` reset survives later `status`, `tick`, and `start`
invocations even when the start consumes no restart ordinal. The fold falls back
to the latest restart epoch, then the latest exhaustion epoch, then `epoch-1`.

Every append uses the non-claim per-append fence rule: acquire, one stale-lock
recovery and retry on `state.lock.busy`, append, release. A still-busy fence is
the delivered `state.lock.busy`; a failed append is `state.write.failed`; a torn
or unreadable record set is a delivered `state.*` failure, never a fabricated
count or zero. The restart namespace is exactly `coordinator/<coordinatorId>`,
disjoint from lane and economics keys. See
[Coordinator Supervision](feature-coordinator-supervision.md).

## Loop record kinds

Two additive record kinds join `delivery.state.v1` with no schema-version bump
and no migration. Both are written and read only by the loop supervisor under the
loop identity (`loop-main` by default), both are append-only with latest-wins
reading by ledger sequence, and both live under loop-scoped key prefixes that no
other family reads or writes.

| Kind | Payload schema | Store-scoped key | Writer | Consumer |
|---|---|---|---|---|
| `loop.session` | `delivery.loop.session.v1` | `loop.sessions:<loopId>` | One append per session acquisition and one per state change (`active` → `ended`) | The session re-find, the live-only status keys, and the recorded title |
| `loop.stop` | `delivery.loop.stop.v1` | `loop.stops:<loopId>` | One append per stop transition (`requested` / `cleared`) | The pre-claim start fold, the running loop's cycle-boundary read, and the status stop keys |

A `loop.session` payload carries `schemaId`, `sessionRecordId`, `loopId`,
`sessionId`, `harnessKind`, `pid` (a positive integer, or `null` when the adapter
supplies none), `processStartTimeMs` (a positive integer, or `null`), `title`
(the fresh-spawn title, or `null`), `state` (`active` / `ended`), `acquiredAt`,
and `recordedAt`. A `loop.stop` payload carries `schemaId`, `stopId`, `loopId`,
`action` (`requested` / `cleared`), `mode` (`drain` / `immediate`, or `null` on a
clearance), and `recordedAt`; no pid, holder, or instance field participates.

A replayed `sessionRecordId` or `stopId` appends nothing. A read classifies a
malformed payload of either kind as `state.store.torn` and fails closed rather
than dropping the record — the stop fold must never read as "not stopped". Appends
ride the delivered non-claim per-append fence path. The coordinator family reads
only its own identity's keys, so it neither reads nor writes these kinds; the
daemon family neither reads nor writes them; and the loop never writes a daemon
lane. The ledger schema version (`delivery.state.v1`) is unchanged. See
[Loop Supervision](feature-loop-supervision.md).

## GH-238 additive daemon records

Seven additive kinds join `delivery.state.v1` with no schema-version bump,
migration, or backfill. A store that has never seen a daemon record reads
verified-empty.

| Kind | Payload schema | Store-scoped key | Writer / reader |
|---|---|---|---|
| `daemon.instance` | `delivery.daemon.instance.v1` | `daemon.instance` | `daemon start`/`daemon stop`; lock ownership, status, takeover evidence |
| `daemon.heartbeat` | `delivery.daemon.heartbeat.v1` | `daemon.heartbeat` | the resident daemon; liveness, staleness, diagnostics |
| `daemon.lane` | `delivery.daemon.lane.v1` | `daemon.lanes:<REF>` | the resident daemon; reconciliation, status, the lane projection |
| `daemon.reconciliation` | `delivery.daemon.reconciliation.v1` | `daemon.reconciliations:<instanceId>` | `daemon start`; start report and diagnostics |
| `daemon.preemption` | `delivery.daemon.preemption.v1` | `daemon.preemptions:<REF>` | the resident daemon; preemption application |
| `command.receipt` | `delivery.command.receipt.v1` | `command.receipts:<effectId>` | the external-effect primitive and the daemon's DM-18 redrive detection |
| `outbox.effect` | `delivery.outbox.effect.v1` | `outbox.effects:<effectId>` | the external-effect primitive and the production commit/phase-complete path; intent, state machine, recovery |

- `daemon.instance` carries `schema`, `instanceId`, `pid`, the non-path `scope`
  digest, `lockToken`, `operation` (`acquired`, `taken-over`, `released`,
  `immediate-stop`), `acquiredAt`, `heartbeatAt`, optional `releaseReason`, and
  optional `takeover` evidence (previous instance, previous token, last
  heartbeat, heartbeat age, takeover time). The latest record wins; a live
  instance is never silently replaced.
- `daemon.heartbeat` carries `schema`, `instanceId`, a monotone `ordinal`,
  `beatAt`, `uptimeMs`, `queueDepth`, `laneCounts` (`delivering`, `idle`,
  `parked`, `failed`), optional `currentSpawn` (`ref`, `sessionId`), `cursor`,
  and `recordedAt`. A reader never fabricates a beat.
- `daemon.lane` carries `schema`, `ref`, the daemon execution `state`
  (`delivering`, `detached`, `completed`, `failed`, `preempted`), optional
  harness/session/process identity, optional `ledgerPosition`
  (`lastCompletedPhase`), `spawnOrdinal`, optional `liveness` (`classification`,
  `observedAt`), optional `detachedAt`, optional `classification` (`alive`,
  `interrupted`, `crashed`), optional `resumeIntent` (`questionId`, `mode`), and
  `recordedAt`. One current record per ref.
- `daemon.reconciliation` carries `schema`, `instanceId`, `queue` counts
  (`entries`, `edges`, `parks`), `lanes[]` (`ref`, `classification?`, `action`,
  `restarts`, `reason?`), `duplicates`, `questions[]`, `startedAt`,
  `completedAt`, `truncated`, and `recordedAt`. `duplicates` is measured from
  the verified ledger across the queue, lane, blocker, outbox, and receipt
  identity kinds: a repeated kind plus identity whose payload is identical to
  the first is a duplicate append, while a payload-changing update is not; a
  checked read returns `0` only when it found none. A replay of the same instance
  appends no second report.
- `daemon.preemption` carries `schema`, `ref`, `repository`, `closeRef`,
  `parkCause` (`preempted-for-close-item`), `conditionType` (`preemption`),
  `holder`, `state` (`pending`, `applied`, `withdrawn`; only `pending` and
  `applied` are written), `requestedAt`, optional `appliedAt` and `boundary`,
  `evidence[]`, and `recordedAt`.
- `command.receipt` carries `schema`, `effectId`, `attempt`, `queryVerdict`
  (`found`, `not-found`, `unreadable`), `status` (`applied`, `already-applied`,
  `failed`, `unknown`), bounded `evidence[]`, optional `discoveredSha` and
  `baselineHead`, and `recordedAt`. A DM-18 redrive detection uses `attempt: 0`
  and never advances the effect's attempt count or state.
- `outbox.effect` carries `schema`, `effectId`, `intentId`, `ref`, `effectKind`
  (`tracker-transition`, `tracker-comment`, `commit`), `target`,
  `payloadDigest`, `idempotencyKey`, optional `callerPrincipal`, `state`
  (`accepted`, `in-flight`, `applied`, `failed`, `unknown`), `attempts`,
  `checkStrategy` (`query-by-id`, `query-by-log-since`), and `recordedAt`; for
  `effectKind: commit` it also carries `baselineHead`, `changeRef`, `phase`, and
  the sorted normalized `stagedPaths`. It never carries a message, subject,
  body, or fingerprint. An identical intent replay appends no second record; the
  dedupe read and the append execute under one fence acquisition, so concurrent
  same-key replays cannot both append. Receipts remain per-attempt.

`callerPrincipal` is an optional additive field on intent records; a historical
record without it reads exactly as before. The daemon records the DM-18 redrive
detection under the existing `command.receipt` kind. The state schema version,
existing record kinds, and boundary declarations are unchanged.

### The state-root move (GH-365)

`install migrate` moves the host state root from the prior identity's directory to `<home>/<brand.stateDirectoryName>` (`~/.jaiship-state`) as a byte-preserving entry move: every moved file's digest is unchanged, every `header.<workspace>.json` file stays byte-identical, the recorded format identifier and the artifact's accepted state format are unchanged, and no record is re-serialised or re-versioned (TDR-0047). The migration is the one declared command-audit exception: it writes **zero records of any kind** in every mode because it moves the store that would receive the record. The host index is a derived cache re-derived on the next store-opening invocation, and its disagreement warning never redirects a read.
