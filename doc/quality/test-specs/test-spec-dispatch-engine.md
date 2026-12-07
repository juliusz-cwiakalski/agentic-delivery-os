---
ados_distribution: internal
id: TEST-SPEC-DISPATCH-ENGINE
status: Current
created: 2026-11-08
last_updated: 2026-12-07
owners: ["engineering"]
service: delivery-os
links:
  related_changes: ["GH-239", "GH-275", "GH-277", "GH-279", "GH-286", "GH-289", "GH-293", "GH-347", "GH-354", "GH-386", "GH-404", "GH-412", "GH-413", "GH-416", "GH-422", "GH-436"]
  related_decisions: ["TDR-0049", "TDR-0050", "TDR-0051", "TDR-0052", "TDR-0053", "TDR-0054", "TDR-0058", "TDR-0077", "TDR-0078", "TDR-0079", "TDR-0080", "TDR-0082"]
  feature_spec: doc/spec/features/feature-dispatch-engine.md
---

# Test Specification: Dispatch Engine

## Overview

The dispatch suite protects one property: a delivery verdict is trustworthy only when truth decides it, evidence is durable, and authority moves only through a recorded gate. The suite fails if an exit code alone can produce a success claim; if a dispatch that reaches classification appends no attempt record or appends more than one; if a pre-session refusal records a fake attempt or an admission refusal claims a lease or starts a session; if an admission read outcome is forwarded from the adapter instead of classified from its received status; if an exit-0 run with no decisive arm escapes the total derivation or is reported as a success on its exit code; if a clean exit is restarted, a stall is left running, or a terminal lane record is rewritten; if an admission verdict is decided outside the claim, a refusal surfaces an internal containment identity, or a pre-session refusal appends an attempt or a lane; if a false-success incident is hidden or an incident does not reset the evidence window; if a delivered-evidence divergence duplicates, disappears, or becomes locally unresolvable; if evidence of the wrong class counts toward a production handover; if a handover flips more than one repository, cannot be reverted idempotently, or is lost on replay; if the gate's four condition statuses are derived by a second rule, disagree with `unmetConditions`, or a window-level `unverifiable` becomes a third status; if `cleanDispatches` is a dispatch count rather than the corroborated number; if a handover outcome that reads gate evidence omits `conditions`, or the idempotent revert noop manufactures one; if the fleet row evaluates evidence that is not its own repository's, writes a binding, or fabricates a row when the ledger cannot be read; if bash needs the typed CLI to decide fallback; if the daemon path and the one-shot path disagree; if a model call or secret enters help, summary, gate, record, or envelope; if a per-ref operator query appends, fences, rewrites the lane, starts a process, deletes an artifact file, or reads a shell-owned path; if the typed `log` tail stops being the harness's own stdout, its bounds or retention stop holding, or a torn tail is returned as content; if `last-message` stops being the persisted session's final assistant text or stops being redacted before it is bounded; or if a merge path becomes reachable from dispatch.

## Test Scope

- Components under test: the dispatch contracts (`packages/core/src/contracts/dispatch.ts`, `packages/core/src/contracts/harness.ts`, `packages/core/src/contracts/pm-notes.ts`, `packages/core/src/contracts/projects.ts`), the pure domain (`dispatch-result`, `dispatch-liveness`, `dispatch-comparison`, `dispatch-identity`, `dispatch-authority`, `dispatch-gate`, `dispatch-attempts`, `dispatch-resume`, `dispatch-prompt`, `dispatch-tracker`, `dispatch-lane-push`, `lane-launch-plan`), the app tier (`dispatch`, `dispatch-lane`, `dispatch-ledger`, `dispatch-gate`, `dispatch-attempts`, `dispatch-lane-push`, `queue`, `projects`, `daemon-dispatch-result`, `daemon-supervision`), the checkout identity adapters (`packages/adapters/src/file/dispatch-identity.ts`, `packages/adapters/src/file/pm-notes-parser.ts`, `packages/adapters/src/repo/index.ts`), the two harness adapters (`packages/adapters/src/harness/opencode.ts`, `packages/adapters/src/harness/claude.ts`), the fetch and merge seams (`packages/adapters/src/git/fetch.ts`, `git/merge.ts`), the lane-sync record and the behind comparison (`packages/core/src/app/dispatch-lane-sync.ts`, `packages/core/src/domain/dispatch-operator-behind.ts`), the GitHub work-item read and its received-status stamp (`packages/adapters/src/github/client.ts`, `packages/adapters/src/github/normalize.ts`, `packages/adapters/src/io/provider-transport.ts`), the CLI surface (`packages/cli/src/commands/dispatch.ts`, `commands/push.ts`, `commands/sync.ts`, `output/dispatch-text.ts`, `output/push-text.ts`, `output/sync-text.ts`, `index.ts`, `edge.ts`, `production.ts`, `entrypoint.ts`, `daemon-compose.ts`), the help and prompt-required inventory, the static no-shell invariant (`scripts/checks/no-shell-dispatch.ts`), the four bash entry points plus `scripts/lib/dispatch-authority.sh`, and the six `dispatch` error rows.
- GH-335 contracts under test: the pinned supported-version window and probe grammar with their closed verdict/refusal identities, the declared integration mode with its origin, the two additive optional spawn/resume members (the caller's agent identity and the resolver's single-seat binding) and the additive per-spawn environment context, the four new pre-session refusal identities with the declared `detail.harness` evidence member, the additive attempt facts (held `sessionIds`, recorded `binding`, `harnessVersion`, `versionVerdict`, `mode`, `modeOrigin`), and the additive `delivery.harness.telemetry.v1` row fields (`seat`, `resolvedModel`, `durations`, `absentObservedAxes`).
- GH-347 contracts under test: the dispatch-owned `dispatch.lane` record kind, payload schema, key prefix, and latest-wins read; the optional `capabilities` declaration carried on the session port (every production adapter declares; an absent declaration stays undeclared and keeps the engine's fail-open capable default); the optional harness `terminate` member and its `terminated`/`escalated`/`reaped` result, with `reaped` reporting an exact-identity match rather than an OS reap; the confirmed-versus-unconfirmed termination gate that starts no second session; the fresh-spawn title grammar and bound; the injection-delay vocabulary (`claim-fence`, `tracker-ladder`, `terminate-grace`); the `pmNotes` completeness fact; the caller-scoped restart admission; the arm-keyed corroboration sufficiency entries beside the unchanged token-keyed map; the dispatch claim's no-renewal outcome set; and the permanent `PARITY_PROOF_BOUNDARY` constant.
- GH-422 contracts under test: the per-lane binding set over the three-source roster with its narrowed binding seat resolution, the record-only declared environment entry (`valueFrom: "record"`), its validation and its confinement to the session-bearing path, the coverage refusal at admission and its pinned bounded summary on the unchanged `provider.profile.invalid` identity, the additive `seats` member on the durable lane record, the `dispatch.seat-binding` record kind with its payload, four closed verdicts, coarse divergence identity, write moments and append-on-change rule, the identity-only projection inside the harness telemetry adapter, and the additive `seats` and `seatVerification` members on `dispatch status` beside the bounded `seatBounds` and per-seat members on `lanes`.
- GH-422 exclusions: no lane is dispatched to make a real seat run a model; the committed block's substitution and precedence were probed once at delivery time, outside this suite, and the reference-host classification of a pre-change lane is recorded evidence rather than an assertion. The delivered telemetry capture's `cost` and `tokens_*` selection is asserted unchanged, never exercised as the pivot's path.
- Contracts under test: the optional `preflight` admission port and its status-keyed refusal identities, the trusted-refusal marker's narrow forwarding rule, the three additive record kinds and the derived authority document, the closed evidence-class and comparison vocabularies, the eleven-token taxonomy with its projection and derivation classes, the pinned failure-token pairs, the delivered-evidence divergence shape and its per-work-item dedupe, the local-only resolve typing, the four-condition handover gate, the shared `DispatchConditionStatus` shape (`{condition, status: "met" | "open"}` in the declared `truth, coverage, floor, corroboration` order) with the invariant that the open set equals `unmetConditions` in order, the summary's `cleanDispatches` (identical to `corroboration.satisfied`) and trailing-run `consecutiveCleanDispatches`, the handover data's outcome table (four gate-reading outcomes carry `conditions` and `reversible`; the idempotent revert noop is the single evidence-read-free exemption), the `repos.v1` row's additive `reversible` and `handoverGate` fields at their declared order and the unchanged five-column text table, the `production` evidence scope, the read-only non-persisting row binding, the `attempts.v1` read-side contract with its sixteen-field projection, total order and declared bounds, the additive resolve result (unconditional `local-evidence` mode, subject repository, shared repository-scoped divergence block), and the bounded read/output constants.
- Exclusions: no real repository is flipped and no real pilot evidence is accrued; the controlled proof uses the real state store and command path with injected harness, tracker, CI, and VCS ports. No live network, live model, or real merge is exercised. Evidence retention and cross-host authority are out of scope.
- GH-413 contracts under test: the dispatch-owned profile-window watch composition and its three-state setting (with the watch composed only for a harness that declares a terminate operation, so a terminate-less harness reads `iteration-start-gating` even with pausing enabled), the additive `providerProfile` on every `active` `dispatch.lane` record, the standing-park occupancy and recovery rule with the pre-session `dispatch.resume-parked` row at exit `2` for an un-expired park while `queue.single-flight` covers a running lane, the recovery pass running before the first session so an unrecoverable park starts no session and is refused `queue.park-condition-stuck` at exit `2`, the not-preserved recovery's budget-only admission whose only refusal is the delivered terminal exhaustion record and typed question, the lease renewal cadence `min(lane.liveness-interval, queue.lease-ttl / 2)` with its own-last-write ownership key including the post-collection withhold's per-step renewal, the lost-lease return that appends no terminal lane record and returns `dispatch.state-unverified` before derivation (before or inside the withhold), the additive `status` park fact and the unchanged `stale`/`delivering` verdict, the configuration-derived `peakEnforcement.mode`, the optional bounded episode fact on the result, and the `dispatch stop` grammar (the two accepted `--until` forms and the past or non-canonical refusal), running predicate, confirmed-terminate rule, and success output.
- GH-413 exclusions: no pre-session park exists, so no test asserts one; the declared admission residual (one observation cadence plus the applied grace of billing for a dispatch admitted inside an already-open window) is stated, never asserted as zero; and the reference-host real episode is observed after the upgrade, not by these suites.
- GH-416 contracts under test: the prompt-required `push <ref>` command (its grammar, its machine and human answer shapes and bounds, its 0/1 exits, and its act-then-append ordering), the structural branch resolution over the opaque `branch:` declaration and the delivered convention read with its four typed refusals, the append-only `dispatch.lane-push` record (payload members, the 512-byte bound, the full-hex head read from the invocation checkout, the attempt/session binding, the per-ref key prefix, latest-wins), the closed eight-token refusal-cause vocabulary on the seam's `detail` member split into one guard-only token and seven recordable child-act causes, with a missing or ambiguous destination and a non-repository path classified `remote-unavailable` and an HTTP 403 or not-granted write classified `auth-rejected`, the `lane-push:<verdict>` and `lane-push-cause:<cause>` evidence references reserved ahead of the sixteen-reference slice, the additive `lanePush` fact on `dispatch status` with its one additional bounded record read and unchanged zero posture, and the two product surfaces (`pm.md`'s `pr_creation` step and the built lifecycle prompt's one sentence) asserted separately.
- GH-416 exclusions: no live remote, no real credential chain, and no session transcript are exercised. The act's transport is the injected child runner, the parity harness's scripted outcome, or a fake remote keyed by ref; the single declared exception is the AC-1 fixture's setup, which builds a real temporary repository and resolves `HEAD` through the delivered fixture helpers before the act. A session's prose final message stays a declared coverage boundary: the final-message clause is pinned through the two product surfaces, never by reading a transcript.

## Test Levels

### Unit and pure-domain tests

- `tests/behaviour/dispatch-truth-derivation.test.ts` and `dispatch-state-unverified.test.ts` — the one total derivation order, the retired ledger no-work arm, the subsumed exit-0-no-artifact arm, tracker facts, and the unverifiable-truth token.
- `tests/behaviour/dispatch-liveness.test.ts` — progress signals, absent readings, the two-evaluation stall rule, the terminal pre-restart verdict set, and the undecidable-truth predicate.
- `tests/behaviour/dispatch-comparison.test.ts`, `dispatch-evidence-record.test.ts`, `dispatch-evidence-class.test.ts` — comparison shape invariants, evidence-class declaration and immutability, record completeness, and privacy bounds.
- `tests/behaviour/dispatch-false-success.test.ts`, `dispatch-unevaluable.test.ts` — false-success classification, the unreadable-versus-contradicted corroboration distinction, and record-level versus window-level degradation.
- `tests/behaviour/dispatch-identity.test.ts` and `tests/structure/dispatch-authority-view.test.ts` — repository identity resolution, rename stability, checkout-scoped marker reuse, and the atomic authority view.
- `tests/behaviour/dispatch-dual-run-floor.test.ts`, `dispatch-gate-evidence.test.ts`, `dispatch-gate-window.test.ts`, `dispatch-divergence.test.ts` — floor-only semantics, corroboration, incident-exclusive window, and divergence folding.
- `tests/behaviour/dispatch-delivered-evidence-divergence.test.ts` — the delivered-evidence predicate over the classifier outcome and readable ledger, at most one open divergence per (repository, work-item reference), the divergence-before-attempt order, the failed-divergence-append and orphan directions, replay, and summary counting.
- `tests/behaviour/dispatch-resolve-diagnostics.test.ts` — local-only resolve, preserved `state` identities with their own projections, the distinguishable not-found sentinel mapped to `input.value.rejected`, note clamping, and replay idempotency.
- `tests/behaviour/dispatch-worktree-lifecycle.test.ts` — the worktree-lane fixture over real temporary git repositories: lease → provision → spawn order, the sibling placement, the main checkout on its base branch and clean throughout, the lane record's worktree path, the provisioning refusal releasing the lease with zero retries and zero spawns, the explicit `lane.worktree-root`, the symlink alias never participating in the placement, the derived lane environment, and the in-checkout exception at the same seam.
- `tests/behaviour/dispatch-production-worktree.test.ts` — the default-mode lane through the real production composition, one program per invocation: detached provisioning at the base tip, the lane's phases in the worktree, resume on the lane's delivery branch, the terminal-record fresh provision, the rollback of a failed provisioning, the post-landing deferral, the bounded runner-log sweep (scratch discarded, truncation disclosed, same-date merge preserving earlier files, a nothing-preservable refusal), and the end-to-end merge → closeout over a repository that does not ignore `tmp/`.
- `tests/behaviour/git-adapter-worktree-seam.test.ts`, `git-adapter-worktree-enumeration.test.ts` — detached linked-worktree creation at the base tip, the linked-only enumeration, the branch-checked-out-elsewhere check both ways, the typed refusal matrix with zero inventory residue, and the position-independent main-versus-linked reading proven over shuffled and reversed listings.
- `tests/checks/worktree-seam-house-style.test.ts` — no shell, no force token, and no network in the create path, the fixed argv form, planted canaries that fail the scan, and the refusal matrix proving one git call per refusal and zero git calls behind the seam-side validations.
- `tests/behaviour/host-index-worktree-pin.test.ts` — the registration root derived from a worktree invocation equals the physical main checkout across lane commands (zero flips), the entry survives worktree removal plus maintenance (zero prunes, `repos list` keeps its row), and worktrees never appear as rows of the flat record set.

### Command and ledger tests

- `tests/behaviour/dispatch-harness-lease.test.ts` — harness resolution, lease claim, pre-session refusals, and spawn-refused recording.
- `tests/behaviour/dispatch-admission-preflight.test.ts`, `dispatch-admission-read-mapping.test.ts`, `dispatch-admission-diagnostics.test.ts` — admission ordering before the lease, zero side effects and zero requests on a credential refusal, the status-keyed read-outcome matrix with identity and kind asserted together, the name-only bounded summary in machine and human output, the trusted-refusal marker, and the admission read budget and latency.
- `tests/behaviour/providers/github-inputs.test.ts`, `github-trap.test.ts` — the real GitHub client and normalizer stamp the received 2xx status onto a decode failure, keep 404 as `provider.not-found`, preserve any other non-2xx status, and leave a thrown transport status-absent.
- `tests/behaviour/dispatch-harness-verdict-mode.test.ts` — the success side records the normalized observed version, the window verdict, the selected mode and its origin; each pre-session refusal carries exactly its mapped `detail.harness` member and appends no attempt record; the unassigned named agent carries no member; the daemon producer records the held identity and a binding only when one exists; the scripted projection is exactly `{error, runId}`; and every committed capture replays with one handle acquisition, full drain, and unchanged evidence.
- `tests/behaviour/dispatch-harness-acquisition.test.ts` — the real opencode adapter over a scripted JSONL stream through the dispatch composition: the handle is returned before the session completes, `collect` stays pending across at least two liveness polls, the recorded call order is spawn → collect → liveness → classify, and a pre-session failure still collapses to `dispatch.session.spawn-failed`.
- `tests/behaviour/dispatch-watch.test.ts` — progress-based watching at the lane cadence, the recorded verdict trail, a transient stall cleared by later progress, a persistent stall at the bound classifying `max-restarts`, and a below-bound stall terminating the session and resuming it in-process with no silent second spawn.
- `tests/behaviour/dispatch-envelope.test.ts`, `dispatch-error-envelope.test.ts`, `dispatch-harness-default-detail.test.ts`, `dispatch-harness-default-spawn.test.ts`, `tests/structure/dispatch-envelope-detail.test.ts`, `tests/golden/dispatch-text.test.ts`, `tests/golden/dispatch-errors.test.ts` — machine envelope fields, the data-bearing attempt-stage `data.error`, the additive `DispatchEnvelopeError.detail` on the pre-session spawn path (identified and bounded), the default-allowlist spawn through a synthetic `opencode` on a controlled `PATH`, verbose human detail versus the four-key text, the post-spawn collection failure, four-key text order, and classified failures.
- `tests/behaviour/dispatch-evidence-record.test.ts`, `dispatch-evidence-class.test.ts` — one attempt record per classified dispatch and one per attempt-stage failure.
- `tests/behaviour/dispatch-resume.test.ts`, `dispatch-restart-budget.test.ts`, `dispatch-resume-economics.test.ts` — resume modes, phase-ledger continuity, the operator-resume admission at the persisted bound (a clean exit keeps its classification; only a stall produces `max-restarts`), and resume-economics refusal.
- `tests/behaviour/dispatch-dual-run-summary.test.ts`, `dispatch-handover.test.ts`, `tests/golden/dispatch-summary.test.ts` — summary reporting, readable-but-unmet refusal, handover, reversal, and idempotent replay under an advancing clock.
- `tests/behaviour/dispatch-merge-absence.test.ts`, `tests/structure/dispatch-merge-boundary.test.ts`, `dispatch-imports.test.ts`, `dispatch-composition.test.ts`, `dispatch-preflight-contract.test.ts`, `dispatch-resolve-composition.test.ts` — no merge path, composition honesty, the optional-preflight contract, the production preflight wiring and ordering, the production harness composition, and the production-composed gate, handover, resolve, resume-lane, rename-invariant identity, and per-repository identity isolation paths.
- `tests/structure/cli-edge-seam.test.ts`, `entrypoint-bin.test.ts` — the declared truth-read key registered for redaction from injected environment facts (literal and prefixed references) and the entrypoint/bin secret seam.

The attempt read side and the extended resolve result (GH-289) are covered by:

- `tests/behaviour/dispatch-attempts-ref.test.ts` — `dispatch attempts` reference resolution (explicit flag and the active-change default), the three unresolvable-context cells, the limit grammar (1 and 100 accepted; `0`, `101`, `-1`, `abc`, `07`, `+7`, ` 7`, `001`, and a missing value refused with zero reads), the total order across identical start instants and two insertion orders, and the request-grammar refusals.
- `tests/behaviour/dispatch-attempts-contract.test.ts` — the sixteen-field projection (exact key set, singular `divergenceRef` present or explicit `null`, no undeclared key), `endedAt` and stored instants, the comparison projection with its not-applicable null token, `matched`/`hasMore`, and the no-gate-key cells.
- `tests/behaviour/dispatch-attempts-bounds.test.ts` — the 65,536-byte page declaration, the 5,000-record ledger window with the ledger scope winning, the count-only foreign disclosure over the retained window, exactly one verified store read, and latency at the ledger bound.
- `tests/behaviour/dispatch-attempts-digest.test.ts` — the declared digest with its reviewed three-row and empty goldens, the seven cells, the closed corroboration derivation, the 40-line/8,192-byte human budget with its declared cut, and repeated-run determinism.
- `tests/behaviour/dispatch-attempts-scope.test.ts` — two checkouts on one host root, the migrated root's count-only disclosure independent of `--ref`, the non-checkout refusal, and the read-only-with-respect-to-evidence proof (stable evidence bytes, unchanged record counts, no binding marker).
- `tests/behaviour/dispatch-attempts-refusals.test.ts` — a verified empty history at exit 0, and the torn, unknown, and permission-denied store identities with their delivered projections, never an empty history.
- `tests/behaviour/dispatch-resolve-result.test.ts`, `tests/behaviour/dispatch-divergence-count.test.ts`, `tests/structure/dispatch-attempts-count-rule.test.ts` — the resolve extension (unconditional mode, subject repository, exact counts), replay idempotency, the blank and long note cells, the one deterministic resolve line, the 25-open shared count with 20 identifiers and `idsTruncated`, and the single-computation structural pin with zero list-length derivation.
- `tests/structure/dispatch-attempts-taxonomy.test.ts`, `tests/checks/dispatch-attempts-test-isolation.test.ts`, `tests/structure/dispatch-attempts-composition.test.ts`, `tests/behaviour/dispatch-additive-stability.test.ts` — taxonomy closure over the new surfaces, test isolation, the single pointer route from evidence to the gate, and the delivered shapes with the four delivered-form refusals under `acceptsAnyFlag`.

### Operator surface tests

The GH-354 operator surface is covered by:

- `tests/conformance/dispatch/dispatch-operator-grammar.test.ts` — the family grammar, the four `query` discriminators, and the refusal identities over a poisoned runtime, so "decided before any runtime call" is observable; `tests/structure/dispatch-operator-composition.test.ts` — an uncomposed query surface refusing `input.value.rejected`, never crashing or answering an empty success, and the production composition supplying all four surfaces.
- `tests/conformance/dispatch/dispatch-operator-status.test.ts` — the real lane read, repository scoping before the fold, the `delivering`/`stale`/`marker`/`probe` derivation, the absent-ref answer at exit `0`, and the failed-read typed `state.*` identity.
- `tests/conformance/dispatch/dispatch-operator-isdel.test.ts` — both `is-delivering` forms, the 0/1 exits with the boolean in `data`, the 20-ref bound and its truncation fact, and a stale active lane answering not in progress.
- `tests/conformance/dispatch/dispatch-operator-log.test.ts` and `tests/behaviour/dispatch-operator-log-bounds.test.ts` — the addressed-directory read, the stitched two-file join, the torn-tail drop, the tail grammar, the one truncation fact and its precedence, the black-box `no-log`/`unreadable`/empty distinctions, and the human byte bound.
- `tests/conformance/dispatch/dispatch-operator-message.test.ts`, `tests/behaviour/dispatch-operator-message-composition.test.ts`, and `tests/behaviour/dispatch-operator-transcript-opencode.test.ts` — the capability-gated seam (the Claude Code gap is adapter data, never a test-local branch), the closed ladder, the finality rule, the redact → flatten → bound → mark order against the delivered chokepoint, and the adapter returning stored text verbatim while the query composes the bound.
- `tests/conformance/dispatch/dispatch-operator-persist.test.ts` and `tests/behaviour/dispatch-operator-artifact-writer.test.ts` — the per-stream sink bound before the first value, the one-LF writer rule, the per-file cap by segmentation with an oversized value continued and reconstructed, the newest-two retention, and a sink fault changing no token, exit, record, or evidence.
- `tests/conformance/dispatch/dispatch-operator-posture.test.ts` — zero appends, zero fences, zero process starts, zero deletions, byte/mode/mtime stability, planted shell artifacts unchanged, and the zero-shell posture across the new surfaces.
- `tests/conformance/dispatch/dispatch-operator-matrix.test.ts` and `tests/checks/operator-proof-boundary.test.ts` — the 4-query × 3-lifecycle-state answer matrix from one registry, byte-identical over two runs, and the permanent proved/not-proved boundary.
- `tests/checks/operator-contract-invariance.test.ts`, `tests/checks/operator-seam-identity.test.ts`, `tests/behaviour/dispatch-operator-latency.test.ts`, and `tests/checks/dispatch-operator-test-isolation.test.ts` — the closed contract pins extended additively only, every case driving a real production seam (with a planted reimplementation rejected by name), the 1,000 ms per-query latency budget over the 5,000-record store, and suite isolation from the operator's real state directory.

### Evaluation-surface tests

- `tests/behaviour/dispatch-clean-accrual.test.ts` — `cleanDispatches` equals `corroboration.satisfied` and is not a dispatch count, the trailing-run streak (a non-clean tail breaks it without changing accrual), an uncorroborated success claim counted but not clean, the empty-window zeros and declared empty-window statuses, the pure-fold agreement, the accrual walk (counted, clean, first-appearance coverage, streak), and a resolved divergence leaving the numbers unchanged.
- `tests/behaviour/dispatch-conditions-projection.test.ts` — one shape in the declared order with exactly two keys per entry and closed statuses, an eligible window reading four `met`, a missing class opening `coverage` and `floor`, the open set equalling `unmetConditions` in order on every fixture family including the truncated one, and `corroboration`/`floor` opening without a fabricated status.
- `tests/behaviour/dispatch-handover-conditions.test.ts` — the four gate-reading outcomes carrying four conditions and the noop carrying the declared absences; the no-record exemption; a torn attempts ledger or unreadable divergences ledger never refusing the noop; the `reversible` truth table; the recorded revert refusing under a torn attempts ledger while the noop answers; the unchanged record key set and replay; per-repository isolation; `verdict == "unverifiable" ⟺ truncation present` including the recorded revert's verdict; unchanged handover text; and the noop over a torn or unreadable **handover** ledger refused `dispatch.state-unverified` at exit `2` with no data.
- `tests/behaviour/repos-handover-gate.test.ts`, `tests/behaviour/repos-list-contract.test.ts`, `tests/behaviour/projects-flat-alias.test.ts` — the row's two additive fields in the declared order, agreement with the summary over one ledger and exclusion of foreign records, an unreadable ledger or unresolvable identity failing `repos.state-unavailable` at exit `2` with no row, a truncated read reporting `unverifiable` plus `truncation`, two reads over unchanged state byte-identical, the read re-evaluating and writing nothing, and the `projects.v1` / `projects list --flat` alias carrying neither field byte-identically.
- `tests/behaviour/engine-first-cross-surface.test.ts`, `tests/behaviour/dispatch-additive-stability.test.ts`, `tests/golden/dispatch-summary.test.ts` — the summary, handover, and row agreeing on one ledger; the `truncated` family is a ledger longer than the declared read bound, so the truncation is real and the summary, the handover, and the row all carry `verdict: "unverifiable"` with one identical `truncation` object; the delivered summary and handover shapes extended by appending only with key order pinned; and the summary text lines (`clean_dispatches=`, `consecutive_clean_dispatches=`, `conditions=`) in place before the optional truncation line.
- `tests/checks/engine-first-no-flip.test.ts`, `tests/checks/engine-first-hermetic.test.ts`, `scripts/.tests/test-engine-first-shell-parity.sh` — the handover use case as the only authority writer with reads appending nothing, no live call in the change's surface, and the four entry points' stdout byte-identical across the two authority states with the pointer on stderr only.

### Dispatch-owned peak pausing and operator stop tests

The GH-413 dispatch-owned watch and `dispatch stop` are covered by:

- `tests/behaviour/dispatch-peak-parity.test.ts` — the dispatch-owned watch and the daemon's watch take the same stop or no-stop decision for the same profile, rule data, and injected instant through the same decision layer; neither composition derives its own rule.
- `tests/behaviour/dispatch-peak-watch.test.ts` and `dispatch-peak-episode.test.ts` — a window that opens while the lane runs and one that opens mid-iteration both park at the window's start and resume; the watch stays active to the terminal classification; one episode yields exactly one `stop`, one `parked`, and one `park-edge` under one episode id, with the complete recorded frame (profile, end, stop instant, grace deadline, preservation).
- `tests/behaviour/dispatch-peak-stop-grace.test.ts` — exactly one terminate call per stop with `graceMs` the smallest of the remaining profile grace deadline, `coordinator.kill-grace`, and the time to the effective window end; the recorded deadline never exceeds the profile's derived maximum; the stop-request instant is measured at the seam, and the park lands no later than the window-open observation plus the applied grace.
- `tests/behaviour/dispatch-peak-preservation.test.ts`, `dispatch-peak-recovery.test.ts`, `dispatch-peak-resume.test.ts` — preservation routing (`preserved` resumes the preserved session with one `resumed` and no ordinal; `session-state-not-preserved` consumes one ordinal and emits no `resumed`), budget exhaustion escalating the delivered terminal refusal with its exhaustion record and typed question (including a zero or absent restart budget refusing exactly as the stall restart does), the lease released, and resume admission never resuming into an observed open window or past an active owner hold. No non-terminal recovery refusal is asserted, because none exists under the budget-only admission.
- `tests/behaviour/dispatch-peak-standing-park.test.ts` — the pre-session `dispatch.resume-parked` refusal of an un-expired standing park at exit `2` with no claim, no spawn, and no stop, occupancy suppressing a second stop while an expired park stands, an expired standing park recovered through the delivered pass before the next episode (the pass runs first and the open window then parks exactly once), an unrecoverable park refused `queue.park-condition-stuck` at exit `2` with no stop and the standing park left as the only park, and the real mutating pass surfacing a stuck `clear-observed` marker.
- `tests/behaviour/dispatch-lease-liveness.test.ts` — the renewal cadence `min(lane.liveness-interval, queue.lease-ttl / 2)` across several TTL boundaries and with the interval configured at or above the TTL; the own-last-write ownership key with a re-dispatch preserving the lease id and appending a newer heartbeat; the `lease:not-owned` no-op appending and extending nothing; the owner-hold source guard; renewal-failure evidence and retry; one renewal before each step of the post-collection withhold with the heartbeat age on return below the TTL; and the lost-lease return (before and inside the withhold) appending its own attempt and no terminal lane record, returning `dispatch.state-unverified` before derivation, and leaving the successor's lease untouched.
- `tests/behaviour/dispatch-peak-lease-park.test.ts` — the parked interval over a real store with the renewal port bound to the real `renewDispatchLease`: a ten-minute park across several TTLs renews the real lease record, a second dispatch while the park stands is refused `dispatch.resume-parked` at exit `2`, the parked and recovered records belong to the same durable family, the lease identity is preserved, and the heartbeat age stays below the TTL.
- `tests/behaviour/dispatch-peak-nomination.test.ts` and `dispatch-peak-setting.test.ts` — the nomination on every `active` record (first acquisition, restart iteration, post-park resume) with pre-change absence never fabricated, and the disabling key's three values with the delivered configuration refusal for a non-boolean.
- `tests/behaviour/dispatch-peak-isolation.test.ts` and `dispatch-peak-owner-hold.test.ts` — only the parked profile's lane parks and resumes while another profile's lane keeps running with its lease and supervision, and the owner-hold precedence writing no park of its own with the park record byte-unchanged across the deferred resume.
- `tests/behaviour/dispatch-peak-surfaces.test.ts`, `dispatch-peak-mode.test.ts`, `dispatch-peak-byte-identical.test.ts` — the additive `status` park fact with the unchanged `stale`/`delivering` verdict across the `live`, `unknown`, and `dead` probe arms; `lanes` rendering `parked:peak-window` with `until` and the delivered `leaseHolder` and `board` listing the same row; the production composition reporting `window-watch` with pausing enabled on a harness that declares the terminate operation, `iteration-start-gating` with pausing disabled, and `iteration-start-gating` for a terminate-less harness (Claude Code) even with pausing enabled, with record-derived `parkClaimed`; and the no-park payloads byte-identical apart from that one mode value.
- `tests/behaviour/dispatch-peak-result.test.ts` and `dispatch-peak-spend.test.ts` — one result per invocation with the unchanged token and exit, the pause-and-resume summary for a resumed episode and the terminal exhaustion arm with its record, typed question, and parked state, and the zero-spend reading over dispatch-owned episodes in both directions.
- `tests/behaviour/dispatch-peak-determinism.test.ts` — paired-run byte-identical decisions, records, events, and summaries; the armed fetch canary; and the no-timer/no-credential source scan over the new modules.
- `tests/behaviour/dispatch-peak-production.test.ts` — two arms through the real `createProductionComposer`: a terminate-less harness (`claude-code`) writes no park and `lanes` reads `iteration-start-gating`, and an opencode session with no matching live terminate identity appends no park. The other production-composition arms the change names are not delivered and this page does not claim them.
- `tests/behaviour/dispatch-stop.test.ts`, `dispatch-stop-cause.test.ts`, `dispatch-stop-refusal.test.ts`, `dispatch-stop-safety.test.ts`, `dispatch-stop-handoff.test.ts`, and `dispatch-stop-race.test.ts` — the peak-window-only grammar with the required `--until`, accepted in the canonical `Z` form (`2026-11-12T12:00:00Z`) or the exact millisecond form, the `until-required` reason at `input.value.rejected` before any lane read, and the past and non-canonical refusals; the running predicate (active, session identity, no open park of any cause) and the not-running `queue.precondition.unmet` refusal with nothing written, including an unconfirmed terminate; the same stop a window-open episode sends (one terminate, the composed grace, TERM before KILL, no second signal path) and the park written only after a confirmed terminate; the record-mediated hand-off with the owning invocation's grace-plus-cadence re-read, its per-step renewal, and its entry into the wait-and-resume path; and the one classified outcome when a request races a session end.

### Lane evidence push tests

The GH-416 lane-side push is covered by:

- `tests/behaviour/dispatch-lane-push-command.test.ts` — the answer and exit contract (the accepted act's declared members at exit `0`, exactly one push invocation with the corrected argv shape `git push <resolved push remote> HEAD:refs/heads/<branch>`, the refused act as a data-bearing answer at exit `1` with no error identity, the human block's order and bound, and the grammar refusals before any act or append), act-then-append ordering (a failed append discloses `recorded: false` with one act, no record, and the answer's declared member set; an oversize record crosses the 512-byte bound and is disclosed the same way; a re-invocation performs another act and appends another record), and the two bounds the same file owns (one child per invocation with the fixed argv, the 60 000 ms default and no shell, and one branch read, one checkout read, one push, and one append per invocation with no lane-push read on the write path).
- `tests/behaviour/dispatch-lane-push-real-git.test.ts` — the real-git arm (TC-LGIT-001) over `tests/fixtures/dispatch/parity/temp-repo.ts`: the seam's DEFAULT runner and DEFAULT timeout against a temporary checkout and local bare remotes, proving a first push accepted, a repeat push of an equal head accepted with the remote ref unmoved, a moved remote refused `non-fast-forward` with the ref unmoved, the guard names refused with no child and no ref, a missing destination refused `remote-unavailable` with its configuration unchanged, the four push-remote precedence positions each pushing to the expected remote only, every configured remote a local path, the matrix identical across two independent runs, and no temporary directory left behind. It is the only suite that can prove git accepts the argv: every other push proof injects a runner that returns scripted text.
- `tests/behaviour/dispatch-lane-push.test.ts` — the ticket's AC-1 and AC-2 fixtures over a real temporary checkout and a keyed fake remote: no wrapper alive still leaves the remote head equal to the checkout head through one act with nothing authored, and a repeat act on an equal head is accepted with no cause and a second record.
- `tests/behaviour/dispatch-lane-push-resolution.test.ts` — the four typed refusals (declaration and convention disagree, no match, ambiguity, an unsafe resolved name) each naming the observed state with no act and no record; the two unique-resolution arms (declaration plus convention agree; no declaration and a unique convention match); the shared safe-ref predicate with the protected-name membership check refusing what the predicate accepts; the protected-set arm's structural unreachability from a resolved name; the command importing both and re-declaring neither; and the seam's direct-consumer guard refusing before any child.
- `tests/behaviour/dispatch-lane-push-record.test.ts` — the exact member set with no cause on acceptance, one recordable cause and the 512-byte bound on refusal, transport text never reaching the record, two invocations appending two records under the per-ref key prefix, and the attempt/session binding with its absence (a manual run without a lane record, and an unreadable lane store that leaves the identity absent while the act still lands).
- `tests/behaviour/dispatch-lane-push-causes.test.ts` — the seam naming one closed cause on each child-act outcome, the seven recordable causes each with one child and one cause, `spawn-failed` mapping to `failed`, the timeout keeping its member-less shape, locale-flavoured and URL- or token-bearing text classified away, the two classification boundaries (a missing destination and a non-repository path are `remote-unavailable`; an HTTP 403 and a `Write access … not granted` rejection are `auth-rejected`, never falling through to `remote-unavailable` or `unclassified`), both boundaries also driven through `push <ref>` on the command path, the guards refusing before any child for a direct consumer, the engine's parity act consuming the outcome only (two different causes leaving verdict, evidence, exit, comparison, and push block identical), and the command recording each of the seven causes.
- `tests/behaviour/dispatch-lane-push-fold.test.ts` — the refusal fold reserving both references, the acceptance fold beside `push:clean`, no fabrication from a foreign attempt, an absent record, a foreign repository, or a torn family with exactly one bounded read, the disclosure arms (a truthful `pr-open` beside a recorded failure, the delivered `push-parity-unmet` row firing once when parity fails, and an unrewritten stale record), and the classification arm after an accepted lane push (equal heads, zero engine push invocations, `push:clean` and `lane-push:pushed` once each).
- `tests/behaviour/dispatch-status-lane-push.test.ts`, `tests/golden/dispatch-status-worktree.test.ts` with `tests/golden/status-lane-push.txt`, and `tests/conformance/dispatch/dispatch-operator-posture.test.ts` — the fact carried verbatim on both verdict arms, absence as an absent key with the delivered members and lines byte-identical, the committed additive golden, and the posture count (three delivered bounded record reads plus the GH-412 at-most-one lane-sync family read, with zero appends, fences, process starts, and network calls).
- `tests/structure/lane-push-answer.test.ts` and `tests/checks/lane-push-surfaces.test.ts` — the answer bounds and redaction, and the two product surfaces asserted separately: the `pm` definition's ordered tail (`@pr-manager` → URL note → `workflow next` state completion → `push` → final message → STOP), its refusal and `no commit` rules, the built prompt's one sentence with the five markers unchanged, the two feature pages stating the same order, and the prompt inventory naming `push <workItemRef>`.
- `tests/checks/dispatch-contract-invariance.test.ts`, `tests/structure/dispatch-token-home.test.ts`, and `tests/fixtures/events/state-additivity-baseline.json` — the closed lane-push verdict and cause vocabularies with their declared growth, no `failed` literal outside the contracts home, and the state-additivity baseline gaining exactly the three lane-push constants.

### Lane lease, cap, budget, sync, and behind tests

The GH-412 parallel-lane work is covered by:

- `tests/behaviour/queue-lane-lease.test.ts` — the `worktree` scope under the per-lane key `queue.leases:<repository>#<ref>`, the per-`(repository, work item)` fold (two valid lanes of one repository sharing a holder and an instant, a duplicate acquisition for one lane failing closed), the liveness/staleness/takeover predicates unchanged, and the operator and daemon `repo-exclusive` key preserved.
- `tests/behaviour/queue-lane-lease-read-cost.test.ts` — the claim's bounded lane-sync family read, its prefix scoping, and the in-memory consumption filter.
- `tests/behaviour/dispatch-lane-cap.test.ts`, `dispatch-lane-cap-atomicity.test.ts` — the cap-1 regression pin (the delivered `queue.lease-conflict` byte-identical, no capacity text), the cap-2 concurrent claim under two worktrees, the `cap:<n>; live:<n>` capacity detail above cap 1 with the deterministic newest other-ref live lease, the `repo-exclusive` lease filling every slot, and the refusal appending nothing under the fence.
- `tests/behaviour/dispatch-lane-budget.test.ts` — `queue.budget-unmet` for a positive floor with no declared balance or one below `floor × (live + 1)`, the empty-repository arm (`live = 0`), and the refusal naming the floor, the required total, and the declared or absent balance.
- `tests/behaviour/dispatch-lane-sync-admission.test.ts` — `queue.sync-budget-exhausted` for any record in a live lane's family carrying `iteration` (including a later `up-to-date` record after a `synced` one), and the unreadable family failing closed with the delivered `state.*` identity.
- `tests/behaviour/dispatch-lane-sync-record.test.ts`, `dispatch-lane-sync-fold.test.ts` — the record's exact member set and presence rules (no `baseHead` on `failed`, no `iteration` unless this invocation merged, 1024-byte bound, `paths` sorted and cut to a whole-path prefix with the additive `pathsTotal` beside it), one record per default-form invocation that performed an act, the answer-only `sync-budget-exhausted` never recorded, and the `sync:<outcome>`/`sync-cause:<cause>` evidence reservation beside `push:` and `lane-push:` at nine of sixteen.
- `tests/behaviour/dispatch-sync-command.test.ts` — the grammar (one positional ref, `--check`), the data-bearing answer and 0/1/2 exits including the append-failure split (`synced` and both `up-to-date` answers fail closed at exit `2`; `conflicted`/`failed` keep their answer at exit `1` with `recorded: false`), the five answer values, and the human bound.
- `tests/behaviour/dispatch-sync-tail.test.ts`, `dispatch-sync-tail-refusals.test.ts`, `dispatch-sync-gate-verdicts.test.ts`, `dispatch-sync-reentry.test.ts` — the sync tail's order keyed on `consumed`, the one bounded fetch and append-only merge, the post-sync gate, the synced-head push, the CI-only head read, the refusal arms (conflict, unmet precondition, gate `FAIL`/`ERROR`, refused push, red/pending/unknown CI) each with no pull request, and the re-entry that re-runs the sequence over the corrected range.
- `tests/behaviour/dispatch-sync-bounds.test.ts`, `dispatch-sync-real-git.test.ts` — the 60 000 ms one-attempt fetch and the `fetch --no-tags --refmap= <remote> <base>` write confined to `FETCH_HEAD`, proven over a real temporary checkout and local bare remote.
- `tests/behaviour/git-fetch-seam.test.ts`, `git-fetch-seam-real-git.test.ts` — the fetch seam's fixed argv, non-interactive and remote-name guards, closed refusal causes, one attempt, and the no-shell posture.
- `tests/behaviour/dispatch-status-behind.test.ts` and `tests/conformance/dispatch/dispatch-operator-behind-posture.test.ts` — the `behind` fact on `dispatch status` (present exactly when computable, absent byte-identically otherwise), the at-most-one family read and at-most-two local git invocations per lane, zero network calls, and the read-only posture.
- `tests/behaviour/dispatch-multi-repository.test.ts` — the multi-repository refusal after one bounded local plan read, before the queue-entry lookup and the claim, with an absent or unreadable plan keeping `queue.entry.unobserved` and an unparseable/member-less plan behaving as before.
- `tests/behaviour/board-repository-cap.test.ts`, `lanes.test.ts`, `lanes-parked-stall.test.ts` — the additive `behind` cell on the board and `lanes`, with delivered rows byte-identical when it is absent.
- `tests/behaviour/closeout-per-lane.test.ts`, `closeout-worktree.test.ts` — per-lane worktree removal and per-lane queue removal, with a sibling lane's worktree, branch, logs, lease, queue entry, and lane record untouched.
- `tests/behaviour/config-lane.test.ts` — the four `lane.*` keys with their defaults, their `config.value.invalid` validation, and the worktree guard (`lane.max-concurrent-lanes` named when cap > 1 and `lane.disable-worktrees: true`).
- `tests/checks/dispatch-contract-invariance.test.ts` and `tests/fixtures/events/state-additivity-baseline.json` — the lane-sync record kind, schema, key prefix, the two closed outcome vocabularies, the closed cause set, the four `lane.*` key constants, and the `sync:<outcome>`/`sync-cause:<cause>` evidence builders pinned in their contracts home; the state-additivity baseline gains exactly the lane-sync constants.

### Seat binding and verification tests

The GH-422 seat-binding work is covered by:

- `tests/behaviour/seat-binding-set.test.ts` — one pure total binding set over the committed configuration (24 agents per profile, ascending byte order), the narrowed binding seat resolution, an override publishing the redirected seat's model under the agent's own variable, and the delivered `targetSeatName` untouched beside it.
- `tests/behaviour/seat-binding-admission.test.ts` — the coverage gate refusing immediately after the nomination and before the credential preflight and the lease claim on `provider.profile.invalid` with the pinned bounded summary, the reachable validated-configuration shape, the checkout agent no profile binds, the single-seat profile binding every agent, and nothing appended.
- `tests/behaviour/seat-binding-spawn-env.test.ts`, `seat-binding-hostile-env.test.ts` — the record-only entry taking its value from the validated record only with absence failing closed and the parent never read, the entries derived from the binding set, the delivered minimal environment on the version probe, and a hostile launching environment (product family, both legacy families, generic and provider-specific names) yielding a child of exactly the declared set with 24 of 24 seats on the nominated model and a defect-present control that fails.
- `tests/behaviour/seat-binding-pivot.test.ts` — the four closed verdicts with the exact normalisation, the ordered total fold rule, the record's three sort keys, the append-on-change key, the disclosed per-session cap, entry bound and walk bound, and the identity-only projection reproducing the delivered grouping including the multi-group and switched stores.
- `tests/behaviour/seat-binding-status-basis.test.ts` — the disclosed basis (`recorded` against the record's set, `resolved-at-read` for a pre-change lane, never written back), the no-member answer for a lane with neither, and the write-free read.
- `tests/golden/dispatch-status-seats.test.ts`, `tests/golden/lanes-seat-bounds.test.ts` — the `status` seat lines and the `seatVerification` block with its counted entry truncation and walk-truncation line, the `seatBounds` summary on every `lanes` form with the per-seat list on `show` only, the 32 and 64 bounds with their counted truncations, and byte-identical goldens for a member-less population.
- `tests/structure/harness-seat-binding-config.test.ts`, `harness-seat-binding-roster.test.ts`, `harness-environment-marker.test.ts` — the committed block's one variable reference per roster agent with no literal, legacy name or cross-agent reference; the three-source roster injected as a sorted list; and the additive `valueFrom: "record"` marker on the harness environment contract.
- `tests/checks/harness-seat-binding-invariant.test.ts`, `seat-binding-boundary.test.ts`, `seat-binding-evidence-bounds.test.ts`, `seat-binding-privacy.test.ts`, `seat-binding-vocabulary.test.ts` — the invariant green on the delivered tree and red by name on each planted drift (a literal, the legacy family in both forms, a missing entry, a mistyped name, a second discovered configuration, an agent definition no profile binds) with a vacuous tree failing; the identity-only projection's selected field set with no cost, token, body, or content column and the untouched delivered capture; the payload bounds including the three-integer `sessionCap` and `walkTruncation`; zero account, credential, prompt, or transcript content on the record, the surfaces, and the evidence files, with a non-vacuity arm requiring all five planted classes to be reported; and the unchanged `provider.profile.invalid` row, harness code set, and envelope with no `detail` member.

### Registration, fallback, and daemon tests

- `tests/behaviour/entrypoint-composition.test.ts`, `entrypoint-help-coverage.test.ts`, `dispatch-help-version.test.ts`, `tests/structure/dispatch-help-inventory.test.ts`, `tests/checks/dispatch-doc-conformance.test.ts` — prompt-required registration, help paths, reference-page coverage, and the stale-ring reconciliation.
- `tests/behaviour/error-classification.test.ts` — the trusted-refusal marker is required for the bounded credential refusal, while an unmarked config-shaped failure and a marked failure for any other `config.*` code keep the untrusted-config suppression.
- `scripts/.tests/test-dispatch-bash-fallback.sh` and `tests/structure/dispatch-bash-authority.test.ts` — the twelve-cell fallback matrix (four scripts × dual-run, authoritative, typed-CLI-absent/broken) and the no-typed-CLI source rule.
- `tests/behaviour/dispatch-daemon-planner.test.ts`, `dispatch-daemonless.test.ts`, `tests/conformance/dispatch/dispatch-daemon-lane.test.ts` — planner output, executor composition, the daemon-path attempt record, and the daemon-less one-shot path. The daemon lane seam is factory-proven here; the production composition mounts the daemon family without a lane composition, so supplying it remains resident-daemon production scope (GH-238).

### Conformance and controlled proof

- `tests/conformance/dispatch/dispatch-e2e.test.ts` — real state and command paths under `controlled-proof` evidence: accrual to eligibility, handover, post-handover dispatch, reversal, and bash fallback.
- `tests/conformance/dispatch/dispatch-fixture.test.ts` — provenance guard: evidence comes from real command invocations, no ledger writer is exposed, and no controlled-proof record counts toward a production repository.

### Parity battery and no-shell tests

The GH-347 battery is offline and deterministic: zero live network calls, zero real child processes, and zero wall-clock assertions; the injected delay recorder is the only time source. The single row registry is `tests/fixtures/dispatch/parity/cases.ts` (43 rows across `class`, `admission`, `resume`, `push-parity` (GH-386), `tracker-outage`, `loop`, `terminate`, and `spawn`), the 11-class table and the permanent `PARITY_PROOF_BOUNDARY` constant live in `tests/fixtures/dispatch/parity/evidence.ts` (nine proven surfaces including GH-386's `push` seam), and the doubles live under `tests/fixtures/dispatch/parity/` (`harness.ts`, `interleave.ts`, `lane.ts`, `pm-notes.ts`, `process-runner.ts`, `seams.ts`, `terminate.ts`), with `temp-repo.ts` supplying the temporary checkout, the local bare remotes, and the configuration-only checkout the real-git arm and the seam-level cause arms use.

- `tests/conformance/dispatch/dispatch-parity-push.test.ts` (GH-386) — every push-parity registry row yields its declared token and delivered exit exactly once through the real command path: clean parity with zero push invocations and `push:clean` evidence; the accepted push with `push:pushed` evidence and exactly one re-read; every rejection class (non-fast-forward, protected branch, credential), the timeout, the spawn-level act failure (OQ-1: the same typed row), the stale re-read, and the remote-ahead state all resolving the identity-less typed failure with the PR URL retained, the not-applicable comparison carrying `push-parity-unmet`, and no divergence; the unreadable parity read staying `state-unverified` at exit 2 and never landing in the row; the unaddressable URL staying outside the precondition; the defect-pin matrix proving a divergent `pr-open` unrepresentable over the closed injected fact space; and the resume variants keeping the delivered resume economics (equal heads idempotent with zero pushes, local ahead reconciled by exactly one push).
- `tests/conformance/dispatch/dispatch-parity-battery.test.ts` — every class row yields its token and delivered exit exactly once, the class table names one row per taxonomy token, the import-identity manifest holds for every seam (including the push seam mounted in the production composition), the registry runs twice with identical envelopes and counts at 11/11 class coverage, the live constant has nine proven and six not-proven ids in order with every row's seam proven, the planted controls fail by name, and the suite reads no change artifact; lane records carry the exact key set with no forbidden payload.
- `tests/conformance/dispatch/dispatch-parity-admission.test.ts` — one admitted and one `queue.single-flight` naming the holder over the real claim and a real store, the refusal appending no attempt, lane, or lease; the dispatch proceeding after the fence frees with recorded bounded waits; a never-released fence returning the `state` kind with zero records; the refusal table mapping to its `ERROR_TABLE` projection; and a refused ref admitting after the live lease is gone.
- `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` — one active record with every DM-1 field before the attempt and one terminal record with the token, outcome, and exact key set; zero lanes and zero attempts for every pre-session refusal; a failed append leaving the token unchanged with a bounded `lane:append-failed`; pre-change attempts and daemon lanes reading unchanged; the daemon reader never returning a dispatch lane and reconciliation appending none; a recorded `pr-open` lane resuming with zero spawns; no recorded lane being an explicit fresh spawn carrying the operator text; an unknown session being a classified failure with one attempt and no spawn; and attach-continue and resume-prompt-reentry at persisted counts being admitted with no ordinal charged.
- `tests/conformance/dispatch/dispatch-parity-tracker.test.ts` — four attempts with waits `[2000,4000,8000]` and no exhaustion reference, five attempts with waits `[2000,4000,8000,16000]` and exit `2` naming exhaustion, and an outage with versus without a decisive artifact resolving through the artifact or `state-unverified`.
- `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts` — signals ordered with the grace honoured and one session before the restart; a clean exit after an earlier mid-run stall, or with no stall, terminating and restarting nothing; the three terminal pre-restart verdicts short-circuiting with no restart; a confirmed termination below the bound consuming one ordinal and running a second iteration; an unconfirmed termination (`terminated: false`) starting no second session and resolving terminal `state-unverified` with `terminate:failed` evidence; a Claude-shaped port carrying its declared terminate gap and the production Claude port's own `CLAUDE_CAPABILITIES` stopping a below-bound stall before any second session; a terminal verdict short-circuiting with one acquisition and no terminate member; undecidable truth resolving `state-unverified` with the stall evidence and no second session; TERM reaching only the tree with exact-identity matches and unrelated pids untouched; spawn-then-resume with one restart record, one attempt, and active/active/terminal lanes; four iterations with three restarts and exhaustion; a persisted count at or above the bound running one iteration with no restart and no terminate; the injected recorder's exact wait budget; and the active/terminal lane pair appending a new pair on a second run.
- `tests/conformance/dispatch/dispatch-parity-spawn.test.ts` — exactly one `--agent pm` and one `--model`; one `--title ticket-GH-347` on a fresh spawn and none on a resume; a deterministic title across refs and runs; the fresh prompt carrying the ref, the base branch, and the five sections with two refs producing different prompts; a resume using the operator text verbatim; a role-less composition recording no binding and rendering no agent or title; and the shipped CLI rejecting `--agent` and `--title` as unknown options.
- `tests/conformance/dispatch/dispatch-parity-no-shell.test.ts` — every registry row running with fixed argv, no shell, and no script path (the GH-386 push-parity rows included, sweeping the git and push seam argv); the injected runner refusing a requested shell or script path by name; and zero real child processes started by the battery's seams.
- `tests/checks/no-shell-dispatch.test.ts` and the named package script `check:no-shell` (`bun run scripts/checks/no-shell-dispatch.ts`) — the static invariant over the declared dispatch-flow surface, which covers GH-386's adapters push seam so the typed stack's first remote-write act is under the same static scan rules: zero script-path literals, zero `shell: true`, zero shell-capable child-process imports or calls, the one permitted `spawn(` carrying a literal `shell: false`, an empty allowlist, and a planted reference failing by name.
- `tests/behaviour/dispatch-push-parity.test.ts`, `dispatch-push-evidence.test.ts`, `tests/structure/dispatch-push-envelope.test.ts` (GH-386) — the act contract (one attempt per classification, fixed argv naming one resolved push remote and one refspec, literal non-shell spawn, injectable 60 000 ms default timeout with no new configuration key, no force flag, fast-forward only by never forcing); the evidence reservation holding under a genuinely overflowing evidence slice with the 16-reference budget intact; the added-cost bound (one parity read on equal heads, exactly one re-read after a performed push, no new provider read class); the envelope block present exactly on the two evaluating outcomes, bounded single-line members within 256 characters, absent everywhere else including pre-change records; pre-change attempts reading unchanged with no fabricated parity facts; and text mode byte-identical over every parity cell.
- `tests/behaviour/dispatch-single-flight.test.ts` — the dispatch-family per-ref verdicts over the real claim and the sibling renewal control: same-ref refusal under another holder and under its own holder, other-ref `queue.lease-conflict`, TTL staleness proceeding, the no-live-lease claim with one record, no lease or attempt record on refusal, and the sibling `queue claim` still renewing its own live same-ref lease.
- `tests/checks/dispatch-contract-invariance.test.ts`, `tests/structure/dispatch-token-home.test.ts`, `tests/structure/harness-stream-contract.test.ts` — the closed vocabulary and pinned contract surfaces: the eleven tokens, projections, exits, attempt schema, and error table; the token home and the push-verdict home; exactly one failure-mapping row (lifecycle push failure, identity-less) and one comparison-reason literal (`push-parity-unmet`) added; the seven required port members plus the optional `capabilities` declaration and the optional capability-gated `terminate`, with the opencode support, the Claude gap, and the absent-declaration default.

## Test Data

Dispatch suites drive `runCli` with an injected command program and injected harness, tracker, CI, VCS, clock, run-id, and fence seams. Fixtures under `tests/fixtures/dispatch/` supply harness evidence, truth reads, ledger records, evidence windows, authority documents, bash authority files, admission doubles (recording credential port and transport), golden refusal envelopes, golden text, and mutation cases. Evaluation-surface fixtures add the clean and uncorroborated success claims, a non-clean tail, an empty window, two repositories' records in one store, and handover ledgers in readable, truncated, torn, and unreadable states. The controlled proof uses a real local state store and real change files with deterministic UTC date advance; only the command path produces its attempt, divergence, and handover records. The production-composition proof seeds attempt records through the delivered ledger append to reach an eligible window, then drives `summary`, `resolve`, `handover`, and resume through the shipped production composer. The parity battery adds the scripted session port over an injected streaming starter, the deterministic two-invocation admission interleaving over a real state store, the seeded dispatch lane, the process-tree model with a virtual clock and a signal log, the injected zero-delay recorder, and the injected process runner that refuses a shell by name. The lane-push suites add a keyed fake remote, a real temporary checkout for the AC-1 fixture setup, the injected push seam's scripted outcomes, and seeded `dispatch.lane-push` records for the fold and status arms. No fixture fabricates a command outcome.

## Test Scenarios

### Scenario: derivation total order

- **Given** a spawned session that exits `0` with no branch commit, no PR, and a readable non-done non-blocked tracker
- **When** the dispatch classifies
- **Then** the result is `noop-lane-nothing-to-do` at exit `0`, corroborated by the tracker fact alone; the subsumed exit-0-no-artifact failure arm no longer exists.
- **And given** the same evidence with an unreadable tracker
- **Then** the result is `state-unverified` at exit `2`, never a success from an exit code.
- **And given** a readable tracker whose state is done and a blocking label
- **Then** the result is `merged` (the tracker arm precedes the blocking arm) and corroborated by the tracker fact alone.
- **And given** branch commits with incomplete or absent pm-notes
- **Then** the result is `partial` at exit `1`; with complete pm-notes it is `finished`.
- **And given** a non-clean end — a reported failure, a tool failure, or a premature end — with a decisive artifact
- **Then** the artifact arm decides (`pr-open` for an open pull request, `finished` for commits with complete pm-notes); the shared classifier's token is used only when no artifact is decisive.
- **And given** a harness-reported timeout
- **Then** it takes no artifact arm: the stall ladder decides, and the derivation yields the session token.

### Scenario: open PR with an unresolvable URL

- **Given** a tracker fact that the PR is open but no resolvable URL
- **When** truth is evaluated
- **Then** the result token is `pr-open-unverified`, `urlResolved` is `false`, the independent tracker comparison token is `pr-open` with outcome `match`, and no divergence is opened.

### Scenario: pre-session refusal versus attempt-stage failure

- **Given** an unknown harness, rejected input, an admission preflight refusal, or a conflicting lease before a spawn
- **When** the dispatch refuses
- **Then** it emits the classified top-level error envelope at the mapped exit (`1`, or `2` for a provider outage or malformed payload) and appends no attempt record.
- **And given** a spawn failure, restart-budget refusal, resume-economics refusal, or harness spawn refusal
- **Then** exactly one attempt record is appended with the pinned failure token and outcome.
- **And given** a pre-session spawn failure
- **Then** `data.error` is a `DispatchEnvelopeError` carrying the underlying harness failure `kind` and `code` in the additive `detail`, with `field` present only when the failure carries one; the `dispatch.session.spawn-failed` identity, token, outcome, exit, and last message are unchanged; non-verbose text stays exactly four keys while verbose human output names the detail.
- **And given** a post-spawn `harness.collect` failure
- **Then** exactly one attempt record is appended with token `state-unverified`, outcome `failed`, and exit `2`, and the envelope carries the classified error under `data.error`.

### Scenario: admission preflight and read classification

- **Given** an unresolvable truth-read credential and a harness session port that records every spawn and resume
- **When** dispatch runs
- **Then** it refuses pre-session with `config.credential.missing` (`kind: "config"`, exit `1`) and a bounded summary naming the resolved source key and the reference, issues zero provider requests, and records zero spawns, zero leases, and zero attempt records.
- **And given** a resolvable credential and a bounded work-item read failing with 401 or 403
- **Then** the refusal is `provider.auth.rejected` (`kind: "provider"`, exit `1`); 5xx or any other status-bearing non-2xx and a status-absent transport failure are `provider.outage` (`kind: "provider"`, exit `2`); a malformed 2xx payload carrying its received status is `provider.payload.invalid` (`kind: "provider"`, platform-provider); and a 404 is `input.value.rejected` (`kind: "input"`, exit `1`) naming the reference without asserting it is wrong.
- **And given** an unknown harness or a malformed reference
- **Then** the input refusal precedes the preflight and the preflight port is never invoked.

### Scenario: delivered-evidence divergence

- **Given** a completed classifier outcome, a readable phase ledger with progress or a complete total, and an unreadable truth read
- **When** the dispatch records the attempt
- **Then** one open divergence with `comparisonClass: not-applicable`, `engineToken: state-unverified`, `comparisonToken: null`, `attempt:<id>` and `truth:unreadable:<ledger|tracker|artifact|state>` evidence is appended before the attempt, and the attempt carries its `divergenceRef`.
- **And given** an open delivered-evidence divergence for the same (repository, work-item reference)
- **Then** a resume or another unverifiable-but-delivered attempt reuses and references it without increasing the unresolved count, and a new divergence opens only after the previous one is resolved.
- **And given** the classifier outcome is not completed, the ledger is unreadable, or the ledger shows no progress and an incomplete total
- **Then** no divergence opens.
- **And given** the divergence append fails
- **Then** one attempt lands with no `divergenceRef` and a bounded `divergence:append-failed` reference, and the underlying state identity is returned; when the attempt append fails after the divergence lands, the orphan stays open, counted, and resolvable.

### Scenario: resolve writes from local evidence only

- **Given** a composed resolve runtime with spy credential and transport ports
- **When** `dispatch dual-run resolve <id> --note <text>` runs
- **Then** neither port is invoked and the resolution comes from local state and the divergence ledger.
- **And given** a store fault such as `state.lock.busy`, `state.store.torn`, or `state.write.failed`
- **Then** the failure carries `kind: "state"` with that identity and its own projection, never `dispatch.state-unverified`.
- **And given** an absent divergence identifier
- **Then** it is the app-local `divergence-not-found` sentinel surfaced as `input.value.rejected` with `kind: "input"` and nothing is appended, never `state.keys.missing`.
- **And given** a note longer than 240 characters
- **Then** the resolution lands with the note clamped to at most 240 characters.
- **And given** a successful resolution or an idempotent replay
- **Then** the result keeps the five delivered keys and adds `mode: "local-evidence"`, the divergence's own `repository`, and the shared `divergences` block, and the one text line reports the same state, append flag, unresolved count, mode, and repository.
- **And given** a blank or whitespace-only note
- **Then** it exits `1` with `input.value.rejected` and appends nothing.

### Scenario: attempt history is a bounded repository-scoped read

- **Given** a repository with attempts on one reference and an active change in the local delivery context
- **When** `dispatch attempts --ref <ref>` runs
- **Then** `data.ref` is that reference, `data.refSource` is `"flag"`, and every row carries the sixteen declared fields with `divergenceRef` present or explicit `null`.
- **And when** `dispatch attempts` runs with no `--ref`
- **Then** `data.ref` is the active change's reference and `data.refSource` is `"active-change"`; an absent, unparsable, or active-change-less context refuses at exit `1` with `input.value.rejected` and names the context file and the `--ref` remedy.
- **And given** a page bound, a 65,536-byte `data` budget, and a 5,000-record ledger window
- **Then** `matched`, `hasMore`, and a single `truncation` object declare every bound that binds, the ledger scope wins, and the human digest declares its own row cut and ends with the coverage/floor pointer.
- **And given** one repository root holding two repositories' records
- **Then** only the invoking repository's rows are returned, foreign records are counted in `excluded.foreignRepository` and never named, and an invocation outside a checkout refuses instead of reading the `unbound` store.
- **And given** a verified empty history
- **Then** it exits `0` with `attempts: []`, `matched: 0`, and `hasMore: false`; a torn, unreadable, or permission-denied store keeps its own `state.*` identity and never reports an empty history, with the exit following that row (`state.permission.denied` is `1`; the platform state rows are `2`).

### Scenario: unreadable corroboration is unevaluable

- **Given** a success claim whose comparison matches but whose corroboration source cannot be read
- **When** the attempt is classified
- **Then** the source is recorded `unsatisfied`, the claim fails corroboration, no divergence is opened, and no false-success incident is recorded or evidence window reset.
- **And given** a readable source that contradicts the claim
- **Then** the attempt is a false-success incident and the window resets.

### Scenario: resume modes and admissions

- **Given** an existing recorded lane and `--resume-prompt`
- **When** the adapter supports attach-and-continue
- **Then** no restart ordinal is consumed and the recorded mode is `attach-continue`.
- **And when** the adapter lacks resume injection
- **Then** the recorded mode is `resume-prompt-reentry` and the prefill cost is acknowledged.
- **And given** a recorded `pr-open` attempt
- **Then** the resolver returns it as the lane, the recorded session is resumed, and zero fresh spawns occur.
- **And given** no recorded lane and `--resume-prompt`
- **Then** the operator text is an explicit fresh spawn, never a fabricated resume.
- **And given** an unknown session
- **Then** the resume is a classified failure with exactly one attempt and no spawn.
- **And given** a persisted restart count at or above the bound
- **Then** the operator resume is admitted, consumes no ordinal, and runs.
- **And when** the re-entry is uneconomical
- **Then** the attempt refuses at exit `1` with the pinned token and appends exactly one record.

### Scenario: one-shot watch and restart admission

- **Given** a running session whose evidence collection is pending
- **When** the watcher polls at `lane.liveness-interval`
- **Then** an advancing session records `progressing` and never stalls, and the verdict trail is recorded as attempt evidence.
- **And given** a healthy spawn that identifies its session on the first stream line
- **Then** the spawn returns its handle before the session completes, and `collect` remains pending while liveness polls.
- **And given** two consecutive sourced no-advance readings followed by an advancing observation and completed evidence
- **Then** the transient stall clears, both verdicts stay recorded as liveness evidence, and the completed session classifies normally rather than `max-restarts`, even when the restart count has reached the bound.
- **And given** a stall still current when evidence collection resolves and a confirmed termination
- **Then** at or above the restart bound the attempt is `max-restarts`/`failed` with the terminal exhaustion record and no second spawn, and below the bound the stalled session is terminated through the declared `terminate` operation, one ordinal is consumed, one `economics.restart` with reason `watchdog.liveness-stalled` is appended, the recorded session is resumed in-process, and the restarted iteration appends no attempt record.
- **And given** an adapter that declares no terminate capability
- **Then** it is never asked, the stall is still recorded, the attempt is terminal `state-unverified` at exit `2`, and no second session starts.
- **And given** a Claude-shaped port that carries the declared terminate gap (the production Claude port's own `CLAUDE_CAPABILITIES`) and a below-bound stall
- **Then** the engine's gate reads the port's declaration, so the stall is terminal `state-unverified` at exit `2` with the stall evidence, zero ordinals, zero resumes, and no second session.
- **And given** a capable adapter whose terminate returns `terminated: false` or rejects
- **Then** the termination is unconfirmed: the stall is recorded with `terminate:failed` evidence, the attempt is terminal `state-unverified` at exit `2`, and no second session starts.
- **And given** a session port with no capability declaration
- **Then** the declaration stays undeclared and the engine keeps its fail-open capable default; the production composition fills every production port from the adapter's exported constant, so the default is reachable only by an explicitly undeclared double.
- **And given** a clean session exit
- **Then** it is terminal: nothing is terminated and nothing is restarted, even at or above the persisted bound.

### Scenario: production composition surfaces

- **Given** the shipped production composer over an injected store, remote, and harness runner
- **When** `dispatch attempts`, `dispatch dual-run summary`, `dispatch dual-run resolve`, `dispatch handover`, `dispatch handover --revert`, and `dispatch <ref> --resume-prompt` run
- **Then** each surface runs through the delivered CLI, the attempt read opens the resolved store against the checkout's repository with persistence disabled, the resume uses the persisted session, the checkout-scoped first-use identity marker binds the repository, two repositories in one home keep separate bindings, a read-only summary never binds an arbitrary `--repo`, and a renamed remote or changed scheduler key does not re-key history.
- **And given** an unresolvable repository argument
- **Then** the surface refuses cleanly at exit `1`.

### Scenario: incident-exclusive window

- **Given** a false-success incident at time T and sufficient counted dispatches strictly after T
- **When** the summary evaluates
- **Then** `windowStart` is T, `windowStartReason` is `false-success-incident-reset`, and a dispatch recorded exactly at T is excluded.
- **And** the four `conditions` read in the declared order (`truth`, `coverage`, `floor`, `corroboration`) with `truth` `open` while an incident or unresolved divergence is in the window, `cleanDispatches` equals `corroboration.satisfied`, and `consecutiveCleanDispatches` is the trailing clean run in ledger append order.
- **And given** no further incident or unresolved divergence, all eleven classes, the floor, and corroboration
- **Then** eligibility is true and all four conditions are `met`.

### Scenario: evidence-class counting

- **Given** a production repository
- **When** the gate counts evidence
- **Then** only `pilot` attempts count; `controlled-proof`, `smoke`, and `fixture` attempts are surfaced as excluded.
- **And given** the controlled repository scope
- **Then** only `controlled-proof` attempts count.

### Scenario: handover and reversal

- **Given** a repository whose evidence bar is readable but unmet
- **When** `dispatch handover <repo>` runs
- **Then** it refuses at exit `1`, names every unmet condition, and changes no authority.
- **And given** the bar is readable and not truncated
- **Then** its data carries the four ordered `conditions` (the open set equal to `unmetConditions` in order), `reversible: false`, and no `truncation`, and `unmetConditions` stays refusal-only.
- **And given** a met bar
- **Then** it appends one handover record, flips only that repository, and refreshes the authority view atomically.
- **And** its data reports the four `met` conditions, `verdict: "eligible"`, and `reversible: true`.
- **And when** `--revert` runs
- **Then** a reversal record restores `dual-run` and history remains; its data carries the four conditions, `verdict`, `reversible: false`, and `truncation` iff the verdict is `unverifiable`; a second `--revert` is a noop at exit `0`.
- **And given** the idempotent revert noop on an already-`dual-run` repository
- **Then** its data carries `recorded: false`, `noop: true`, `operation: "dual-run"`, and `reversible: false`, and no `conditions`, `verdict`, or `truncation`, and a torn or unreadable attempts or divergences ledger never refuses it.
- **And given** the same noop over an unreadable or torn **handover** ledger
- **Then** it refuses `dispatch.state-unverified` at exit `2` with no data and appends no record.

### Scenario: fleet read-time gate evaluation

- **Given** two checkouts on one host root whose ready rows hold evidence for different repositories
- **When** `repos list --json` runs
- **Then** each row carries exactly `repoKey`, `root`, `stateLocation`, `daemonReachable`, `handoverState`, `reversible`, and `handoverGate`, and the block's `countedDeliveries`, `cleanDispatches`, and `conditions` count only that row's own repository identity at the declared `production` scope.
- **And given** a `first-use` row
- **Then** it reports the empty-window evaluation (`ineligible`; `truth` met, `corroboration` met vacuously, `coverage` and `floor` open; `countedDeliveries: 0`) and `reversible: false`, without opening a store.
- **And given** a truncated attempts read
- **Then** the row reports `verdict: "unverifiable"` with `truncation` over the visible window and the read succeeds at exit `0`.
- **And given** an unreadable or torn attempts/divergences ledger, or a ready row whose repository identity cannot be resolved
- **Then** the whole read fails `repos.state-unavailable` at exit `2` with no row and no binding written.
- **And given** two reads over unchanged state
- **Then** the payloads are byte-identical, and the text table stays the delivered five columns.

### Scenario: bash fallback

- **Given** any of the four bash entry points
- **When** the authority view is absent, unreadable, malformed, or torn
- **Then** the script runs as `dual-run` with no typed CLI invocation.
- **And when** the repository is authoritative
- **Then** it prints the deprecation pointer and stays executable.

### Scenario: daemon-driven lane

- **Given** a planned lane and the daemon composition
- **When** the daemon starts, observes, collects, and resumes the lane
- **Then** the planner returns the lifecycle prompt and declared variable names, the lane record is written, and one attempt record is appended with the same token and outcome a one-shot dispatch derives from the same evidence.

### Scenario: worktree lane provisioning and reuse

- **Given** a clean main checkout and a dispatch whose composition supplies the provisioning port
- **When** the work item is dispatched
- **Then** a linked worktree exists at `<worktree-root>/<checkout-basename>-<ref>`, provisioned detached at the base tip before the first phase (no lane branch), the dependencies and gate build are provisioned inside it, the spawn's working directory is the worktree, the lane record carries the path, and the main checkout is on the base branch and clean.
- **And when** an active lane is resumed
- **Then** the recorded worktree is reused after its existence and state are observed — detached at the base tip or on its delivery branch — and a foreign branch refuses (`lane-worktree-branch-mismatch`) while a missing active worktree refuses (`lane-worktree-missing`), neither re-provisioning; a terminal record whose worktree closeout removed provisions a fresh one for the reference's new lane.
- **And when** `lane.disable-worktrees` is set
- **Then** the lane runs in the invoking checkout and every pinned output is byte-identical to a composition without worktrees.

### Scenario: seat binding, refusal, and verification

- **Given** a committed harness configuration, a profile that binds a seat for every roster agent, and a hostile launching environment exporting model-shaped variables
- **When** a lane is admitted and its session environment is built
- **Then** one binding set carries an entry for every roster agent in roster order, the child environment is exactly the declared set with one record-only entry per binding entry, every seat resolves the nominated model, and a hostile parent value is never read.
- **And given** a profile that binds no seat for a roster agent, or an agent definition in the checkout that no profile binds
- **When** the delivery reaches admission
- **Then** it refuses `provider.profile.invalid` at exit `1` with the profile and the unbound seats in the pinned summary, and no lease, worktree, attempt, divergence, handover, lane, or queue record is appended and no session starts.
- **And when** the lane reaches a verification write moment and the harness recorded a different model for a seat
- **Then** one `dispatch.seat-binding` record states the difference per differing `(attempt, session, agent)` identity, a second pass over the same facts appends nothing, the live projection on `dispatch status` computes the same comparison with zero appends and discloses its basis, and `lanes` shows the bounded summary with the per-seat list on `show` only.

### Scenario: controlled end-to-end proof

- **Given** a controlled repository running the real state store and command path under `controlled-proof` evidence
- **When** evidence accrues to eligibility, handover runs, a post-handover dispatch runs, and `--revert` runs
- **Then** the full path succeeds, the bash fallback returns to normal, and the provenance guard proves no hand-inserted evidence.

## Performance and Bounds Tests

`tests/behaviour/dispatch-bounds.test.ts` asserts the bounded summary read, the declared truncation above 5,000 records (`bound: 5000` and the omitted count), the 65,536-byte machine cap, the 40-line/8,192-byte human cap, and the p95 summary latency target. `dispatch-determinism.test.ts` asserts byte-identical replay; `dispatch-idempotency.test.ts` asserts no duplicate records, including a handover replay under an advancing clock; `dispatch-privacy.test.ts` and `tests/checks/fixture-privacy.test.ts` assert no secret, prompt, transcript, or raw payload enters output, records, or fixtures.

## CI Gates

The binding checks are `pnpm check:help`, `pnpm check:no-shell`, `tests/checks/dispatch-doc-conformance.test.ts`, `scripts/checks/error-table-sync.ts`, `scripts/checks/exit-code-literals.ts`, `scripts/checks/prompt-conformance.ts`, and the aggregate `pnpm check`. The parity battery and the no-shell inventory run inside `bun test` as their own suites, so the aggregate gate covers them without a CI-topology change. The bash fallback matrix runs as `bash scripts/.tests/test-dispatch-bash-fallback.sh` alongside the four retained entry-point suites.
