# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-488
Date: 2026-12-11
Pause Required: no
Mode: targeted delta read (round 1 closed `fail` with RFIND-01..09; this round re-reads only the delta each finding needs)

## Facet Summary (facets the delta touches)

- spec_completeness: PASS (AC-03 now maps every delivered record kind; AC-09 now carries every ticket-named security/observability item)
- ac_quality: PASS (AC-01 admits both candidate scopes; AC-02 admits reuse or a versioned successor; AC-13 enumerates required fields and R2 headings)
- plan_coverage: PASS (`plan validate` = valid, tier=full, readyForDevelopment=true; PH-01 covers AC-01..13, PH-02 covers AC-13/14)
- test_traceability: PASS (PROOF-01..14 still one per AC; PROOF-03/09/13 predicates now match their criteria)
- cross_artifact_consistency: PASS (VFACT-04 now matches the delivered per-repository root; AC-03 list == VFACT-17 list == the 60 delivered record kinds; AC-09 == PROOF-09)
- decision_capture: PASS (unchanged; the TDR is the right home, OQ-01 carries the Proposed→Accepted question)
- system_spec_consistency: PASS (AC-02 reconciles with NDJSON control protocol v1 / 65,536-byte frame / 2,000 ms bound / at-most-once; AC-03/04/05 require the sole-durable-truth rule or an explicit supersession of VFACT-02/TDR-0004)
- plan_doc_update_coverage: PASS (goal.docs now names the three existing current-truth pages; NG-05 assigns their reconciliation to #489/#490/#487 as a named follow-up)
- plan_code_area_coverage: PASS (PH-01/PH-02 list their doc paths)
- dod_defined: PASS (criteria + proofs define a testable DoD; PH-01 declares PROOF-01..12 as the phase acceptance and PH-01-S03 walks them)

## Reproduction (delta-focused, from the repository root, `TMPDIR=$PWD/tmp/tmpdir`, `GITHUB_TOKEN=$(gh auth token)`)

| Check | Observed |
|---|---|
| `jaiship contract show GH-488 --json` | revision 9; 14 criteria, 19 facts, 4 decisions + OQ-01, 14 proofs, 2 phases |
| `jaiship lint change GH-488` | passes; shape `phases=2`, `activeFlags=[]`; gateOutcome appended=false (duplicate) |
| `jaiship preflight GH-488` | `verdict=pass checks=7 misses=0`; `typed-block=skipped` (no typed block); commands 8, citations 26, obligations 14 |
| `jaiship workflow status GH-488` | state `contract`, shape `phased` |
| `jaiship review rounds allowed GH-488 --reader pre-code-reader --round 2` | `allowed=yes material_findings=5 large=no ceiling=2 escalation=yes` |
| `jaiship plan validate GH-488` | `verdict=valid artifact=yaml:chg-GH-488-contract.yaml tier=full readyForDevelopment=true` |
| `bash scripts/.tests/test-doc-distribution.sh` | exit 0, no drift, 96 in-scope docs |
| `packages/core/src/app/state-scope.ts:273-274` | `projectStateRoot = (hostRoot, cloneKey) => <projectsContainer>/<cloneKey>` |
| `~/.jaiship-state/host-index.json` | five distinct `stateLocation` values, one per project key (agentic-delivery-os-gh-288, hopkas, hopkas-app, jaiship, menuvivo-recipes-service) |
| `packages/core/src/domain/control-codec.ts:68` | `encodeControlFrame = (frame) => \`${JSON.stringify(frame)}\n\`` (NDJSON) |
| `packages/core/src/contracts/daemon.ts:21,28` | `DAEMON_MAX_FRAME_BYTES = 65_536`; `DAEMON_DEFAULT_RESPONSE_TIMEOUT_MS = 2_000` |
| `packages/core/src/app/control-server.ts:7-8,165` | at-most-once keyed on `connection.id \| request.id \| lockToken`; same-connection replay returns the prior ack |
| `packages/core/src/domain/daemon-supervisor.ts:46-50` | `Type=simple`, `ExecStart=<binary> daemon start --foreground`, `Restart=on-failure`; no `KillMode` line (the #417 defect) |
| `packages/core/src/app/effects.ts` + `contracts/daemon.ts` | `outbox.effect`/`command.receipt` declared and read/appended |
| `*_KIND = "..."` constants in `packages/core/src/contracts` | 58 record-kind constants + `PROVIDER_RECORD_KINDS` (`provider.park`, `provider.announcement`) = 60; AC-03's set == VFACT-17's set == the 60 delivered kinds (only sentence-trailing punctuation differs) |
| `doc/decisions/00-index.md` | last TDR row is TDR-0089; no TDR-0090 row exists |
| `doc/decisions/00-register.md:30,44-46` | State schema row = ADR-0003 + TDR-0004 (`DEC-5`; TDR-0004 §Decision); Update rule replaces a superseded binding record's row with the successor and anchor |
| `doc/templates/decision-record-template.md` | front matter includes every field AC-13 lists (`decision_scope` is the only listed-in-VFACT-19 field the template marks optional); R2 = full record except Rollback/Reversal, Communication Plan, Structured Retrospective, matching AC-13's heading list |
| Reference-host ledger | 51,777,456 bytes / 51,687 records (grew from the contract's measured 51,618; growth, not contradiction) |

Could not reproduce:

- The ticket's exact 0.47 s / ~125 MB `workflow status` figure. Round 1 at the same source revision measured 15.5–20.2 s and ~647–666 MB RSS (worse, same direction). The ledger figure in VFACT-01 is confirmed by growth.
- The ticket's "two lanes cause 10-minute `step done` retries" claim (no live `step done`). Fence contention was observed directly and episodically: this review's own gated `review` appends returned `state.lock.busy` while live dispatch/queue activity ran and succeeded on retry — recorded in VFACT-01.

## Round-1 Finding Closure (closure is the PM's/fixer's act via `review finding resolve`; recorded here, not resolved)

1. RFIND-01 [material] — **CLOSED.** VFACT-04 now reads: *"The state root is per repository clone, not group-wide: projectStateRoot derives <host root>/projects/<cloneKey> … a linked worktree resolves the same clone identity and the same root as its main checkout, and distinct repositories hold distinct roots; the ticket's group-wide sharing premise is not reproduced."* Reproduced: `state-scope.ts:273-274`; five distinct `stateLocation` values. AC-01 (*"one state root per repository clone … a linked worktree shares its main checkout's root, and distinct repositories never share one root"*) and AC-07 rebuild on it.
2. RFIND-02 [material] — **CLOSED.** AC-02 now reads: *"it states the framing relative to the delivered control protocol v1 — newline-delimited JSON from the transport-free codec (one JSON object plus one trailing newline), the 65,536-byte frame bound and the 2,000 ms response bound, and at-most-once actions keyed on connection identity, frame id and lock token — and decides explicitly either to reuse v1 unchanged or to introduce a versioned successor with its own version negotiation and handshake … a length-prefixed framing may not stand unqualified against the delivered NDJSON frame."* Reproduced in `control-codec.ts:68`, `daemon.ts:21,28`, `control-server.ts:165`.
3. RFIND-03 [material] — **CLOSED.** AC-03 now requires *"one complete mapping table assigns every delivered record kind to exactly one class … The kind set the table must cover is [60 kinds]"* and restores *"async outbox covers … doc-distribution."* Verified: the 60 listed kinds are exactly the delivered record-kind set (58 `_KIND` constants + `provider.park`/`provider.announcement`); AC-03's set == VFACT-17's set. PROOF-03 walks the table row by row.
4. RFIND-04 [material] — **CLOSED.** Goal, AC-03 (*"the WAL is the sole durable truth and every snapshot and in-memory view is a rebuildable projection of verified WAL frames … or it explicitly supersedes the state layer's sole-durable-truth rule and TDR-0004's framing"*), AC-04 and AC-05 carry the reconciliation/supersession requirement.
5. RFIND-05 [useful] — **CLOSED.** AC-13 now requires *"states its relationship to TDR-0004 and TDR-0022 (supersedes, amends by scoped supersession, or relates), and … TDR-0090 with its anchor in doc/decisions/00-register.md's State schema row when the record supersedes or amends that binding topic, with the register unchanged … as relates-only otherwise."* VFACT-18 documents the register rule; PH-02-S02 applies it conditionally (does not force a supersession).
6. RFIND-06 [useful] — **CLOSED.** AC-13 enumerates every required front-matter field (`id, decision_type, status, created, decision_date, last_updated, summary, owners, service, classification.rigor, revisit_triggers, links.related_changes, ados_distribution`) and the R2 headings in order; PROOF-13 checks each. (`decision_scope` is optional in the template and correctly excluded.)
7. RFIND-07 [useful] — **CLOSED.** PH-01 goal now declares *"the phase's acceptance is the manual obligation set PROOF-01 to PROOF-12 … cmd-01 only proves the file changed while the doc-distribution guard proves the doc set"*; PH-01's verify adds the `doc-distribution-guard` gate; new PH-01-S03 walks PROOF-01..12 and sends a failure back to PH-01-S01. The machine verify cannot prove document content, but the acceptance path now names and walks every proof — the suggested fix's "declare the manual PROOF-01..PROOF-12 checks as the phase's verify" is met at acceptance level.
8. RFIND-08 [useful] — **CLOSED.** `goal.docs` now names the three existing current-truth pages (`feature-state-layer.md`, `feature-resident-daemon.md`, `feature-event-taxonomy.md`), the goal prose says *"they are reconciled by #489, #490 and #487 as each lands, never by a second truth here,"* and NG-05 assigns reconciliation to those changes. All three files exist; PH-01/PH-02 paths touch only `doc/decisions`, so no plan step writes them.
9. RFIND-09 [material] — **CLOSED.** AC-09 now reads: *"it states the socket permissions, that no secret crosses the protocol, an audit of client identity, and telemetry for queue depth, fsync latency, append rate, client wait time, outbox lag and the service's own health."* PROOF-09 checks each named item and fails any omission.

## New Findings (delta)

None. The delta introduces no material, useful or cosmetic finding that blocks the gate.

Answers to the watch items:

- **AC-03's 60-kind table vs the ticket's four classes.** AC-03 does not over-constrain. The ticket's acceptance itself says *"The async classification above is explicit per record kind, with the durability consequence of a crash at each point,"* and the 60-kind set is exactly the delivered record-kind set (verified from the `*_KIND` constants and `PROVIDER_RECORD_KINDS`), so the table is complete, faithful and writable: every row receives one class and a crash consequence.
- **AC-01 scope language.** It admits both candidate scopes without presupposing one: the model choice is *"extend the delivered daemon and supervisor or a distinct state-service mode,"* and the host-root option is expressly admitted by *"a service scoped to the host root names each repository root it owns and states that distinct roots keep distinct fences and ledgers rather than pretending they share one."*
- **PH-02's register step.** It does not require a supersession the record may not decide: PH-02-S02 is conditional — replace the State schema row *"when TDR-0090 supersedes or amends TDR-0004's state-schema binding,"* and *"when the relationship is relates-only, leave the register unchanged and state that in the record."* The `00-register.md` path is listed as writable, which is correct because the relationship is the record's decision.

Non-blocking precision observations (not recorded as findings, no gate effect): VFACT-17 labels its set "state record kinds" while one member, `retro.evidence`, is a record kind of the retro-evidence sidecar rather than the delivery state ledger; VFACT-19's "must carry" list includes `decision_scope`, which the template marks optional (AC-13/PROOF-13 correctly exclude it). Neither changes the record that can be written.

## Recording Path

- No new `review finding add` events this round (no new finding raised).
- Round verdict to be recorded with `jaiship review verdict GH-488 --reader pre-code-reader --round 2 --verdict pass` (READY). The round-1 findings RFIND-01..09 remain `open` in the review family until the PM/fixer closes them with `jaiship review finding resolve`; this round establishes that the stored text answers each.

## Next Step

The PM resolves RFIND-01..09 against the stored revisions they now cite (`review finding resolve GH-488 RFIND-nn --by <role> --note/--step …`), then advances the change past `pre_code_read` to delivery. No reopen of `contract` is required for any round-1 finding, and no further readiness round is earned by this round (it carries no material finding).
