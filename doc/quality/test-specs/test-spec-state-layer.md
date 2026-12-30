---
ados_distribution: internal
id: TEST-SPEC-STATE-LAYER
status: Current
created: 2026-11-05
last_updated: 2026-12-29
owners: ["engineering"]
service: delivery-os
links:
  related_changes: ["GH-174", "GH-222", "GH-227", "GH-223", "GH-232", "GH-241", "GH-291", "GH-320", "GH-296", "GH-287", "GH-346", "GH-404", "GH-422", "GH-528", "GH-604", "GH-420", "GH-417"]
  feature_spec: doc/spec/features/feature-state-layer.md
---

# Test Specification: State Layer

## Overview

The state-layer suite protects one property: a store either yields verified truth or a classified failure, never a silent zero, an empty record set standing in for corruption, a stale projection, or a partial write presented as landed. The suites drive the public store port over a temporary store and an injected runtime edge, with the implementation-parametrised store conformance suite `tests/behaviour/store-conformance.test.ts` over `STORE_IMPLEMENTATIONS` (delivered entry `file-store`, beside `jsonl` and `sqlite` remaining read/index strategies of the same ledger) and the driver-parity read-strategy suite `state-conformance.test.ts`, exercising corruption classification, boundary validation, guided salvage, index rebuild, fail-closed writes, fences, permissions, and the delivery registry consumer. The fault-injection harness is itself a contract: fault points are named, a raised point is asserted, and storage exhaustion is a distinct, opt-in fault form.

## Test Scope

- Components under test: the state facade (`packages/core/src/state/index.ts`), the ledger verification and tear-topology helpers (`state/ledger.ts`), the runtime-neutral storage-error classification (`state/storage-error.ts`), the reusable artifact boundary (`state/artifact-boundary.ts`), the delivery registry consumer (`state/registry.ts`), the closeout ledger (`state/closeout.ts`), the commit telemetry ledger (`state/commit-telemetry.ts`), the audit consumer (`state/audit.ts`), the retro registry consumer (`state/retro-registry.ts`), the action registry consumer (`state/action-registry.ts`), the evidence sidecar consumer (`state/retro-sidecar.ts`), the coordinator record consumer (`state/coordinator.ts`), the ceremony record consumer (`state/ceremony.ts`), the harness telemetry ledger (`state/harness-telemetry.ts`), the telemetry v2 step and baseline families with re-read migration (`state/telemetry.ts`), the runtime edge (`state/driver/runtime-edge.ts`), and the two read strategies (`state/driver/strategy.ts`).
- Contracts under test: the driver-neutral state vocabulary in `packages/core/src/contracts/state.ts`, the audit vocabulary in `packages/core/src/contracts/audit.ts`, the retro vocabulary in `packages/core/src/contracts/retro.ts`, the action-registry vocabulary in `packages/core/src/contracts/action.ts`, the coordinator record vocabulary in `packages/core/src/contracts/coordinator.ts`, the telemetry v2 vocabulary in `packages/core/src/contracts/telemetry.ts`, the dispatch seat-binding vocabulary in `packages/core/src/contracts/dispatch.ts` (record kind, payload schema, key prefix, closed verdicts and reason, entry and payload bounds, the per-session cap, the walk bound, and the payload guard), and the nine `state` rows in `packages/core/src/contracts/error-table.ts`, synchronized with the documented table in [the result contract](../../spec/features/feature-result-contract.md).
- GH-417 contracts under test: the additive `QueueLeaseRecord` `capacityBasis` (`process` | `external-operation`, absent = process), `effectId` and `releaseEvidence` fields with the closed four-kind release vocabulary (`confirmed-finish`, `kernel-identity-absent`, `service-manager-report`, `provider-evidence`) and bounded payload validation; the release record emitted on an allowed process release and on an external-operation lease's terminal applied or failed `CommandReceiptRecord` with non-empty provider `EffectEvidence` linked by `effectId` (recorded by `appendCommandReceipt` and the outbox drainer), with timeout or lane finish never releasing external capacity; and the host-scoped state service's one lock, socket and logical database over isolated per-root ledgers serving every canonical root under the host root with lazy root admission and root-addressed selectors.
- Integration points: the registry projection and presence-tolerant read, the provider park fold, closeout history, the owner-gate decision ledger, the commit telemetry history and its convergence use, the audit reservation/invocation ledger with its keyed chain and store-managed key artifact, the retro registry's three kinds, the action registry's two kinds under the `retro.actions:`/`retro.action-closures:` prefixes, the independent evidence sidecar with its own key and fence, the coordinator's six record kinds with their ledger-sequence folds and per-epoch ordinals, the closeout-captured harness telemetry families, the v2 step/baseline families behind the spend fold, and the error-table sync check that binds machine and documented rows.
- Exclusions: there is no command surface, so no end-to-end tier applies. Real disk exhaustion, backup/restore, prune/compaction, retro report/export behavior, the action registry's filing/aging/closure behaviour, and the ceremony runner’s command behaviour are out of scope; the telemetry v2 storage-version migration is exercised by re-reading versioned records in a temp store, not by migrating a real historical store on disk. Retro-domain suites are indexed by [the retro feature spec](../../spec/features/feature-retro-pipeline.md#quality-assurance-strategy), action-registry suites by [the action registry feature spec](../../spec/features/feature-retro-action-registry.md#quality-assurance-strategy), and ceremony-runtime suites by [the ceremony feature spec](../../spec/features/feature-ceremony-runner.md#6-quality-assurance-strategy). Windows ACL execution is platform-conditional and is not claimed by a Linux run. Salvage, rebuild, and classification performance is not measured.

## Test Levels

### Unit Tests

Pure suites drive byte strings and record values with no filesystem:

- `tests/behaviour/state-ledger.test.ts` — framing, FNV-1a 64-bit payload checksum, terminal completeness, sequence continuity, schema-version verification, and tear topology.
- The pure cases inside `state-evidence.test.ts` (evidence verdicts) and `state-artifact-boundary.test.ts` (declaration matching).
- `tests/structure/state-contract.test.ts` — the contract surface stays data-only and runtime-neutral.

### Integration Tests

Every integration store lives under a per-test temporary root and is driven through `tests/fixtures/state/harness.ts`. The suites are housed under `tests/behaviour/` because the repository layout is by layer, not by unit/integration directory:

- `store-conformance.test.ts` — the implementation-parametrised conformance suite over `STORE_IMPLEMENTATIONS`, whose delivered entry `file-store` opens the composed file store while `jsonl` and `sqlite` remain read/index strategies of the same ledger; every named port and composed semantics case executes once per registered implementation under the label `<implementation>: <case>` with path-free `StoreObservable` assertions and a fixture guard that scans the live sources plus a planted ledger-write negative control.
- `state-conformance.test.ts` — the driver-parity read-strategy contract over both declared driver kinds (`jsonl` and `sqlite`), covering verified reads, evidence parity, and no caller-visible discriminant; it remains driver-parity rather than the implementation-parametrised suite.
- `state-torn.test.ts`, `state-unknown.test.ts`, `state-evidence.test.ts`, `state-keys.test.ts` — the corruption and unknown matrix, verified-empty distinctness, and exact (never defaulted) key values including falsy ones.
- `state-boundary-validation.test.ts`, `state-artifact-boundary.test.ts` — the four boundary verdicts, write refusal, declaration reuse, and artifact kinds standing in for future registries.
- `state-salvage.test.ts`, `state-salvage-invariants.test.ts` — truncation, salvage record, quarantine, evidence, byte-preservation of the valid prefix, no automatic repair, and mid-record refusal.
- `state-storage-exhausted.test.ts` — fail-closed append, derived-document replace, and salvage writes.
- `state-index.test.ts`, `state-index-post-salvage.test.ts` — rebuild from the ledger alone for absent, corrupt, divergent, and post-salvage indexes.
- `state-fence.test.ts`, `state-atomic-replace.test.ts`, `state-permissions.test.ts` — fence contention and recovery, atomic replace observability, and POSIX permission enforcement.
- `state-error-classification.test.ts` — the nine-code trigger and round-trip sweep.
- `seat-binding-pivot.test.ts` (the ledger half) and `event-state-additivity.test.ts` — the `dispatch.seat-binding` family: the fenced append and its post-append verified read, append-on-change over the newest record for the attempt, the read of the family, and the state-additivity baseline gaining exactly the record kind, payload schema, and key prefix constants. The GH-420 `provider.observation` group-store kind (schema `delivery.provider.observation.v1`, key prefix `provider.observations:`) is likewise pinned as additive in `event-state-additivity.test.ts`, and `state-shard-routing.test.ts` / `state-shard-scope-boundaries.test.ts` keep the routed count at 65 and the group-store count at 47 with the 16 change-shard kinds unchanged. The append-only `provider.observation` history feeds validity-aware observation reuse (clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s failure park TTL, credential failures below the 900s credential park TTL, a parked quota token-limit only before its governing reset, with `reset_missing` stale; re-probe after failure park TTL or passed reset) and history-derived projection samples shared by admission, refresh, daemon and explain with no production injection.
- `phase-registry.test.ts` — the delivery registry consumer's fold, projection, verified reads, and classified failures.
- `board-records.test.ts`, `board-defaults.test.ts` — the owner-gate decision ledger's exactly-one-record idempotency, replay no-op, and torn history.
- `audit-ledger.test.ts`, `audit-outcomes.test.ts`, `audit-timestamp.test.ts`, `audit-identity.test.ts`, `audit-write-failure.test.ts`, `audit-ordinal-gap.test.ts`, `audit-reservation-orphan.test.ts`, `audit-reservation-failure.test.ts`, `audit-malformed.test.ts`, `audit-rebuild-orphan.test.ts`, `audit-redaction.test.ts`, `audit-scenario-m1-23.test.ts` — the audit consumer's two-phase append, exactly-one invocation record per outcome class, durable ordinal and skipped-ordinal findings, timestamp and claimed-identity capture, classified write degradation, malformed-entry classification, redaction, and the seeded end-to-end scenario.
- `audit-chain.test.ts`, `audit-chain-reservation.test.ts`, `audit-chain-reservation-orphan.test.ts`, `audit-chain-mutations.test.ts`, `audit-chain-salvage.test.ts`, `audit-key-artifact.test.ts`, `audit-key-exclusion.test.ts`, `audit-key-open-failures.test.ts`, `audit-chain-cross-process.test.ts`, `audit-salvage-reservation.test.ts` — clean and mutated chain verification over both kinds, salvage continuity, the store-managed key artifact, key exclusion, open-failure identities, and cross-process continuity.
- `audit-read.test.ts`, `audit-read-refusal.test.ts`, `audit-read-time-window.test.ts`, `audit-read-command-filter.test.ts`, `audit-rebuild-orphan.test.ts` — exact filters, inclusive time windows, mandatory bounds and in-band truncation, refusal identity, torn/unknown classification, and raw-token command matching.
- `retro-registry.test.ts`, `retro-sidecar-append.test.ts`, `retro-chain.test.ts`, `retro-chain-mutations.test.ts`, `retro-chain-salvage.test.ts`, `retro-chain-cross-process.test.ts`, `retro-key-artifact.test.ts`, `retro-malformed.test.ts` — the retro registry's three-kind boundary validation and additive seed, collector-fenced sidecar appends and permissions, clean and mutated chain verification, key creation/reuse/open failures, cross-process continuity, salvage continuity, and entry-level malformation preservation.
- `action-store-boundary.test.ts` — the action registry's two-kind boundary validation, the valid/verified-empty verdicts with entry-level malformation in band, the `retro-action-registry` fence namespace, and write refusal for a nonconforming payload. The consumer contract is in [Retro Action Registry](../../spec/features/feature-retro-action-registry.md).
- `telemetry-storage-migration.test.ts`, `telemetry-storage-damage.test.ts`, `telemetry-storage-growth.test.ts`, `telemetry-storage-coexistence.test.ts` — version-declared re-read equality with no in-place mutation or dropped record, the torn/unsupported-version damage identities, linear per-step and per-session-close growth, and the v2 and closeout planes coexisting. The record contract is in [Harness Telemetry v2](../../spec/features/feature-telemetry-v2.md).
- `queue-lane-lease.test.ts` and `daemon-effects.test.ts` (GH-417) — the additive lease payload fields and release-evidence validation, quarantined stale lane capacity staying counted past the TTL until an allowed process evidence kind releases it, and an external-operation lease releasing only when a terminal applied or failed `CommandReceiptRecord` with non-empty provider evidence for the same `effectId` is appended (directly or through the outbox drainer).
- `tests/behaviour/state-service-process.test.ts`, `state-service-routing.test.ts`, `tests/acceptance/resident-state-service-lifecycle.acceptance.test.ts`, `tests/acceptance/state-service-client-reply-flush.acceptance.test.ts` (GH-417) — one host-scoped service serves several canonical roots and lazily admits another under one lock and socket, isolates root-addressed reads, writes and shard maps on restart, reports the host service running for every canonical root under the host root, keeps an unreachable live host socket refused without file fallback, and reconciles every root on restart.
- `install-compatibility.test.ts` — the installed artifact's read-only state-format check over the ledger header: the advisory on the install write paths, the typed verdict on the report path, the bounded header-only enumeration with its cap and truncation flag, and deterministic reporting. The contract is in [Installable Artifact and Install Lifecycle](../../spec/features/feature-install-lifecycle.md).
- `tests/structure/state-scope.test.ts` (lane placement and local-scope cases) and `projects-identity.test.ts` — the managed lane-worktree placement `<worktree-root>/<cloneKey>/<ref>` over the resolved host state root and project key (`scopeProjectKey` literal `unbound` outside a project scope), the default root `<hostRoot>/worktrees`, the explicit `lane.worktree-root` root, the pure `resolveLocalStateScopes` resolver's three scopes (workstation `<hostRoot>`, repositoryShared `<projectStateRoot>/local`, changeLocal `<changeFolder>/.local`), and the shared clone identity: a linked worktree resolves the same clone identity and clone state root as its main checkout. The contract is in [Repositories and the Host Overview](../../spec/features/feature-projects.md), [State Layer](../../spec/features/feature-state-layer.md), and [Dispatch Engine](../../spec/features/feature-dispatch-engine.md#lane-worktrees).
- `tests/behaviour/context-get-section.test.ts` — the `jaiship context scopes <ref>` machine payload (`data.arm: "context"`, `ref`, `scopes.workstation`, `scopes.repositoryShared`, `scopes.changeLocal`), the equivalent human render, and the existing refusal identities for an invalid or unresolved ref; `tests/checks/harness-lane-containment.test.ts` — the committed lane containment's ordered rules over the managed worktree and three local-state scopes: own-worktree access, sibling worktree external denial, repository-shared local external/read/edit carve-out, restored `.env`/`.env.*` ask and `.env.example` allow after the state-root read allow, worktree/local edit allows after the state-root edit deny, state-store edit truthfulness for coder/pm/contract-author with the four edit-* override, and the explicit-root-inside-another-state-subtree limit. `tests/behaviour/commit-staging-scope.test.ts` and `tests/behaviour/closeout-worktree.test.ts` cover the per-change `.local` ignore/forbidden-path exclusion and idempotent closeout removal while preserving the repository-shared local scope and refusal arms.
- `prior-identity-state-fallback.test.ts` — the host-root selection of an identity that declares a prior identity: an absolute `<PREFIX>_STATE_DIR` override disables the fallback, the current default root wins when both exist, the prior default root is selected when only it exists, no second root is created, a prior-prefix state-directory override is never read, and one effective root serves the reads and store operations that follow. The policy contract is in [Repositories and the Host Overview](../../spec/features/feature-projects.md).

### Contract, Structure, and Boundary Tests

- `tests/checks/error-table-sync.test.ts`, `tests/structure/error-table.test.ts` — machine ↔ documented table parity in both directions, row shape, and non-vacuity mutations.
- `tests/structure/state-contract.test.ts`, `tests/structure/audit-contract.test.ts` — data-only contract shape and the exact audit kind/schema/key/field declarations.
- `tests/structure/store-test-classification.test.ts` over `tests/fixtures/state/store-test-classification.json` — content-based classification of store-using test files: exactly one `contract` or `file-only` entry per store-using file (file-only on raw store bytes, layout, paths, digests, permissions, quarantine/salvage or raw layout helpers, with precedence over contract), failing on unlisted store-using or stale non-store entries.
- `tests/structure/store-conformance-ci.test.ts` — the `ts-test` job runs `pnpm build` immediately before the named `Store conformance suite (implementations: file-store)` step, which stays before `pnpm test`; its name enumerates every registered `STORE_IMPLEMENTATIONS` entry and its command runs `tests/behaviour/store-conformance.test.ts`.
- `tests/structure/state-imports.test.ts`, `state-scope.test.ts`, `projects-state-scope-policy.test.ts`, `audit-imports.test.ts`, `audit-surface.test.ts` — import confinement, runtime-API placement, the documented consumer set, the absence of an audit command, the absence of an unbounded dump export, and the one host-root rule with its prior-identity selection over injected existence facts.
- `tests/checks/packed-state.test.ts` — the packed `core/state` subpath imports and runs.

### End-to-End Tests

None apply: the state tier is a local library surface with no command, and all assertions are machine-checkable in process.

## Test Data

- Stores are generated per test by a seed function with deterministic sequences and checksums; no live store is committed. Roots come from `mkdtempSync` with an identifiable label, and teardown removes them.
- The store conformance fixtures live under `tests/fixtures/state/`: `store-implementations.ts` (`STORE_IMPLEMENTATIONS`), `store-conformance-harness.ts` (`StoreObservable` and port-seeded helpers), `store-conformance-cases.ts` (named cases), `store-conformance-guard-fixture.ts` (planted ledger-write negative control), and `store-test-classification.json` (the checked-in classification list); fixtures seed only through the store port and fault only through the runtime edge.
- The harness supplies `createTestEdge` (armed/raised fault points and a mutable clock), `makeIdentity`, `openStore`, `withinFence`, `ledgerText`, `ledgerPath`, an independent FNV-1a oracle, `digestPaths`, `ledgerDigest`, `tailBytesAfter`, `salvageTail`, `quarantineDirectory`, `quarantineFiles`, and `quarantinePath`. Helpers stay in the fixture file so Bun does not discover them as suites.
- Faults are armed by named `StateEdgeFaultPoint` value only. Tests assert both the classified outcome and that the point was actually raised, so a mistyped point fails loudly rather than passing vacuously.
- Indexed cases use the `indexAvailable()` guard and record an explicit skip when no built-in binding exists; a skip never counts as a pass.

## Test Scenarios

### Scenario: Implementation-parametrised store conformance

- **Given** the `STORE_IMPLEMENTATIONS` registry with its delivered `file-store` entry, **when** `tests/behaviour/store-conformance.test.ts` runs, **then** every named port and composed semantics case executes once per registered implementation under the label `<implementation>: <case>`, and no observable carries a path, store root, digest or checksum.
- **And** the named composed cases pin `composed prefix order` (group record first, then change shards in canonical ref order), `composed keyed last-store-wins`, `composed empty-store probe` (verified-empty, no `atSeq`), `composed populated shard probe`, `composed malformed GH-20 header tolerant read` carrying a classified unreadable code, `composed evidence atSeq single versus composed` (`atSeq`/`recordCount`), `composed unknown-kind group placement` and `composed unknown-kind change-ref refusal` (`state.store.unknown`).

### Scenario: Classification matrix

- **Given** a store with a framing break, truncated tail, sequence gap, duplicate, reset, or checksum mismatch, **when** a read or integrity check runs, **then** the result is `state.store.torn` naming the store path and record position before any value returns.
- **And** the evidence carries no payload content and no checksum bytes, and no read returns an empty record set for the non-empty store.

### Scenario: Unknown versus version mismatch

- **Given** a record kind or payload schema undeclared at a validated boundary, **when** it is read, **then** the result is `state.store.unknown` with path, position, and remediation guidance.
- **And** a store written under another schema version remains `state.schema.mismatch`; a verified-empty store stays distinct from both.

### Scenario: Boundary validation

- **Given** a declared artifact boundary, **when** records are read or written, **then** the verdict is one of valid, verified-empty, torn, or unknown, and a nonconforming write is refused `not_landed` with the ledger byte-identical and no default filled in.
- **And** the same declaration applied to a second kind needs no code change: the retro registry declares three kinds under its own prefix, the action registry declares two kinds under the `retro.action` scope, and the ceremony runner declares two kinds under the `ceremony.` prefix with one fenced append and a post-append verified re-read per record.

### Scenario: Guided salvage

- **Given** a terminal torn tail and a held fence, **when** salvage runs, **then** the ledger is truncated at the last valid frame, one `state.salvage` record is appended, the post-tear bytes are written to the quarantine directory with exact extent and store permissions, and the evidence report names the truncation offset, quarantine path and extent, and record counts.
- **And** every pre-tear record is byte-for-byte unchanged and verified-readable; no read path serves quarantined bytes; salvage does not read or mutate the index.
- **And** salvage on a verified or empty ledger is a reported no-op, and salvage on an absent ledger returns a no-op outcome with verified-empty evidence.

### Scenario: No automatic repair

- **Given** a torn store, **when** any read runs without an explicit salvage, **then** the ledger and directory digests are unchanged, no salvage record exists, and only the classified failure returns.

### Scenario: Mid-record refusal

- **Given** a non-terminal integrity break, including a tear whose first break is mid-record and whose final frame is also truncated, **when** salvage is invoked, **then** it fails `state.store.torn`, zero ledger bytes change, and no quarantine artifact or residue is created. Fence contention on a salvage attempt stays `state.lock.busy`.

### Scenario: Terminal-tail repair

- **Given** a store whose last frame is truncated after a clean complete-lines prefix, **when** repair runs, **then** only those tail bytes are removed, the removed byte and frame counts are reported without payload content, every earlier record stays byte-identical, and no record is appended.
- **And** a verified or empty ledger is a reported no-op, and a non-truncated tear or a truncated tail whose complete-lines prefix is itself broken refuses `state.store.torn` with zero byte mutation.

### Scenario: Rebuild from the ledger alone

- **Given** only the ledger — index absent, corrupt, divergent, or on a post-salvage ledger — **when** an indexed read occurs, **then** the index rebuilds from verified ledger truth, reports the rebuild, and converges with the `jsonl` scan.
- **And** a rebuild that cannot write fails `state.write.failed` without serving stale truth, and quarantined bytes contribute no rows.

### Scenario: Fail-closed storage exhaustion

- **Given** an injected exhaustion fault at a pre-commit append, replace, or salvage write point, **when** the write is attempted, **then** the operation fails `state.storage.exhausted` with consequence `not_landed`, the ledger is byte-identical at its last valid frame, no partial frame exists, and a document target stays at its previous version or stays absent.
- **And** a retry lands exactly once, and any non-exhaustion write fault keeps `state.write.failed`.

### Scenario: Error-table binding

- **Given** the machine and documented error tables, **when** the sync check runs, **then** every entry has exactly one documented row and every row exactly one entry, both directions fail closed, and one-sided edits or a phantom code are non-vacuously rejected.

### Scenario: Audit reservation-first append

- **Given** an audited invocation, **when** the audit append runs, **then** one `audit.reservation` record is appended first under the shared fence with the next ordinal from verified ledger truth, the `audit.invocation` record follows with the same ordinal, and the invocation links from its reservation while the reservation links from the preceding audit-domain record.
- **And** a failed invocation append leaves an orphan reservation reported as a skipped-ordinal finding on the next read; a failed reservation append consumes nothing and claims no gap; the command outcome is unchanged in both cases.

### Scenario: Audit keyed chain and key artifact

- **Given** an audit domain built by one or more processes, **when** chain verification runs, **then** every reservation and invocation link recomputes to its stored value, an altered record (including an edit with a recomputed unkeyed checksum and an orphaned reservation) is a chain break naming its position, and a reported salvage removal is not a break.
- **And** `chain-key.<workspace>.json` is created once at the runtime edge, persisted `0600`, verified on open, reused by later processes with zero false breaks, and never appears in a record, configuration, an environment, or a lane.

### Scenario: Bounded audit read

- **Given** a read query with a mandatory limit and optional scope, repo, command, outcome, and inclusive `startedAt` filters, **when** the read executes, **then** it returns only verified invocation records that match, reports matched and returned counts plus in-band truncation, and reports the full chain verdict and skipped-ordinal findings.
- **And** a missing or invalid bound or filter refuses with `input.value.rejected`, the read acquires no fence and writes no audit record (a derived-index rebuild, if any, is reported by the store), and a torn or unknown store classifies without a silent zero.

### Scenario: Seat-binding verification record

- **Given** a lane's binding set and one recorded group per seat
- **When** a verification pass appends its payload under the store fence
- **Then** one `dispatch.seat-binding` record lands under `dispatch.seat-binding:<ref>` with the closed payload, and the post-append verified read observes exactly it.
- **And when** a later pass states the same entry set
- **Then** nothing is appended; a pass that states a new or changed entry identity appends one record whose fold supersedes the earlier one.
- **And given** a wrong record kind, a malformed payload, a count mismatch, or a capped session
- **Then** the first three are `state.store.torn` (never a zeroed verification) and the last is carried as the counted `sessionCap` disclosure with no array member.

## Performance & Load Tests

Not covered. The state layer has no latency or throughput budget; full-history verification cost grows with history and is documented as a known constraint rather than a benchmark target.

## Security Tests

- POSIX creation and open enforcement (`0700` directories, `0600` files) is a hard gate, including the quarantine directory and artifacts; a foreign permission is detected and fails `state.permission.denied` instead of continuing permissively.
- Quarantined post-tear bytes are never served as content by any read path, and salvage never overwrites preserved evidence with a different extent.
- Classification evidence names paths, record positions, and counts only; canary payload and checksum bytes never appear in failures or salvage records.
- The runtime-API confinement and import-confinement suites keep filesystem, clock, and SQLite access inside the driver edge.

## Negative Testing

Negative coverage includes every torn class, undeclared kinds and schemas, missing key sets, nonconforming writes at declared boundaries, salvage on mid-record tears and clean ledgers, repair refusal on non-terminal tears, fence contention, permission violations, index rebuild write failures, and exhaustion at every pre-commit write point. Each negative asserts a classified code, `not_landed` where a mutation was attempted, and unchanged durable bytes.

## Automation Strategy

- All cases are `bun:test` suites under `tests/**/*.test.ts` and run on the pinned Bun version.
- The aggregate gate `pnpm check` runs lint, format, typecheck, the test battery, and the boundary check; the error-table sync check is binding and also runs as its own gate.
- Narrow suites are run first during delivery (classification, salvage, exhaustion, index, contract, boundary), then the full behaviour tier, structure and boundary tiers, and the packed `core/state` probe.
- CI runs `pnpm build` immediately before the named `ts-test` store conformance step `Store conformance suite (implementations: file-store)`, which stays before `pnpm test`, executing `bun test --timeout 30000 tests/behaviour/store-conformance.test.ts` over every registered implementation.
- Mutation-style contract controls copy into a temporary root before editing, so repository files are never modified by a test.

## Test Environment

- Runtime: pinned Bun; no external services, no network, and no real state directory.
- Platforms: POSIX permission behavior is executed on Linux CI; the Windows ACL branch remains platform-conditional and is not verified by a Linux run.
- SQLite: the built-in binding is detected at the edge; when it is unavailable, indexed cases record an explicit skip with the reason.

## Test Coverage Metrics

No numeric coverage threshold is asserted. Coverage is risk-based: every corruption and unknown class, every write boundary under exhaustion, every rebuild trigger, and every state row's real trigger is exercised at least once. A declared code without a trigger is a test gap, not a documentation-only concern.

## Maintenance

- New state codes require a real trigger in the classification sweep, both error tables, and fixtures in the same change.
- New fault points are named in `StateEdgeFaultPoint` and asserted as raised; a typo must fail loudly.
- Golden fixtures that enumerate state codes are regenerated deliberately, never by blanket rewrite.
- When the store format or a driver changes, the conformance suite is the parity gate; a skip is recorded, never converted into a pass.
- A new store implementation is registered in `STORE_IMPLEMENTATIONS` in `tests/fixtures/state/store-implementations.ts` (with its name reflected in the `ts-test` step name), and a new store-using test file is added to `tests/fixtures/state/store-test-classification.json` as `contract` or `file-only`.

## References

- Feature specification: [State Layer](../../spec/features/feature-state-layer.md).
- Audit consumer contract: [Command Audit Ledger](../../spec/features/feature-audit-ledger.md).
- Coordinator consumer contract: [Coordinator Supervision](../../spec/features/feature-coordinator-supervision.md).
- Error-table contract: [Result Contract and Error Table](../../spec/features/feature-result-contract.md).
- Registry consumer: [PM-Notes Lint and Phase Transitions](../../spec/features/feature-pm-notes-lint-and-phase-transitions.md).
- Testing rules: [.ai/rules/testing-strategy.md](../../../.ai/rules/testing-strategy.md) and [.ai/rules/typescript.md](../../../.ai/rules/typescript.md).
- Storage-engine decision: [TDR-0004](../../decisions/TDR-0004-state-storage-engine.md).
- Compatibility consumer: [Installable Artifact and Install Lifecycle](../../spec/features/feature-install-lifecycle.md).
