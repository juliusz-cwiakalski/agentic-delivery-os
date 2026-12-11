# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-488
Date: 2026-12-11
Pause Required: no

## Facet Summary

- spec_completeness: FAIL (AC-03 is per family, not per record kind; AC-09 omits two ticket-named requirements and changes a third)
- ac_quality: PASS (criteria are clear and testable; the gaps below are coverage and consistency, not ambiguity)
- plan_coverage: PASS (PH-01 covers AC-01..AC-13; PH-02 covers AC-13/AC-14; every criterion is represented)
- test_traceability: PASS (each AC-01..AC-14 has PROOF-01..PROOF-14; PROOF-13 carries TC-01)
- cross_artifact_consistency: FAIL (VFACT-04 contradicts the delivered state scope and AC-07; AC-03 and AC-09 diverge from the ticket's acceptance list)
- decision_capture: PASS (the TDR is the right home for the decision; F5 is a useful note on the 00-register update rule)
- system_spec_consistency: FAIL (AC-02 contradicts control protocol v1's NDJSON framing and frame bound; AC-03/AC-04 do not require reconciliation with the state layer's sole-durable-truth rule; VFACT-04 contradicts TDR-0022)
- plan_doc_update_coverage: PASS (goal.docs is `none`, which the guide allows for a decision-only change; F8 records the deferral)
- plan_code_area_coverage: PASS (each phase lists its affected doc path)
- dod_defined: PASS (criteria plus proofs define a testable DoD)

## Reproduction

Commands run from `/home/juliusz/git/jaiship/jaiship-GH-488` with `TMPDIR=$PWD/tmp/tmpdir` and `GITHUB_TOKEN=$(gh auth token)`.

| Check | Observed |
|---|---|
| `jaiship contract show GH-488` | revision 3; 14 criteria, 16 facts, 4 decisions + OQ-01, 14 proofs, 11 work steps, 2 phases |
| `jaiship plan validate GH-488` | `verdict=valid`, `tier=full`, `readyForDevelopment=true`, exit 0 |
| `jaiship preflight GH-488` | `verdict=pass`, `checks=7`, `misses=0`; `typed-block=skipped` because the ticket carries no typed block. The fold is not wedged by this run |
| `jaiship lint change GH-488` | gate appended; shape `phases=2`, `activeFlags=[]` |
| `bash scripts/.tests/test-doc-distribution.sh` | exit 0, no drift, 96 in-scope docs |
| `jaiship workflow status GH-488` | state `preflight`, shape `phased`; next `workflow next GH-488` |
| Reference-host ledger `/home/juliusz/.jaiship-state/projects/agentic-delivery-os-gh-288-2c548742/ledger.default.jsonl` | 51,620,502 bytes (~49.2 MB), 51,521 records. The ticket measured 49,141,888 bytes / 48,820 records on 2026-12-10; the PM's 2026-12-11 13:38Z note records 51,557,831 bytes / 51,452 records. Growth, not a contradiction |
| `jaiship workflow status GH-488` cost | three runs: 17.66 s / 662,864 KB RSS, 15.505 s, 20.233 s. The ticket's 0.47 s / ~125 MB is not reproduced; the observed cost is worse. The PM's note records 16.83/16.93/15.06 s at ~661 MB |
| `packages/core/src/domain/control-codec.ts:68` | `encodeControlFrame` returns `${JSON.stringify(frame)}\n` — newline-delimited, not length-prefixed |
| `packages/core/src/contracts/daemon.ts:21,28` | `DAEMON_MAX_FRAME_BYTES = 65_536`; `DAEMON_DEFAULT_RESPONSE_TIMEOUT_MS = 2_000` |
| `packages/core/src/domain/daemon-supervisor.ts` | renders `Type=simple`, `ExecStart=<binary> daemon start --foreground`, `Restart=on-failure`; no `KillMode` line (the #417 defect) |
| `packages/core/src/state/index.ts:296,299,488-498` | `ledger.<workspace>.jsonl` and `fence.<workspace>.lock`; `appendRecord` calls `requireFence` then `verifiedState()` and numbers `records.length + 1` (O(history)) |
| `packages/core/src/app/state-scope.ts:6,273,547` | one project state root per checkout: `<host root>/projects/<project key>`, `stateLocation = projectStateRoot(hostRoot, marker.cloneKey)` |
| `~/.jaiship-state/host-index.json` | five distinct `stateLocation` values, one per project key; distinct repositories do not share a state root |
| `packages/core/src/state/daemon-lock.ts`, `packages/adapters/src/daemon/unix.ts`, `packages/core/src/app/control-server.ts` | `daemon.lock` 0600 in a verified 0700 dir; `daemon.sock` 0600, path checked; at-most-once keyed on connection id, frame id and lock token |
| `packages/core/src/app/effects.ts` + `packages/core/src/contracts/daemon.ts` | `outbox.effect` and `command.receipt` are declared and read/appended |

Could not reproduce:

- The ticket's exact 0.47 s / ~125 MB status figure. The measured cost is 15.5–20.2 s and ~647 MB RSS. The direction (O(history), high RSS) is reproduced and is worse; the exact number is stale.
- The "two lanes cause 10-minute `step done` retries" claim. No live `step done` was available. Fence contention was observed directly and episodically: this review's own gated appends returned `state.lock.busy` while live `dispatch` and `queue add` processes ran, and succeeded on retry.

## Findings

Each finding below is also a `review` event: RFIND-01..RFIND-09, all recorded through `jaiship review finding add`, round 1, raised by `pre-code-reader`.

1. [material] **fact** — contract `VFACT-04` (and the ticket's problem statement)
   Gap: VFACT-04 says the fence and ledger names are "group-wide" and that "a group's repositories share one fence and one ledger". The delivered state-scope policy gives one project root per checkout key (`state-scope.ts` `projectStateRoot`, `<host root>/projects/<cloneKey>`, TDR-0022); the host index shows distinct `stateLocation` per project key. Distinct repositories in a product group do not share a ledger or fence; only worktrees of one repository do. AC-07's per-repo shards already contradict VFACT-04.
   Suggested remediation target: contract (facts, and the ticket premise it restates)
   Suggested fix: correct VFACT-04 to the delivered per-repository project root, state that worktrees of one repository share it and distinct repositories in a product group do not, and make AC-01/AC-07 build the scope decision on that corrected base. Record the ticket premise as unreproduced.

2. [material] **contract** — contract `AC-02` / `PROOF-02`
   Gap: AC-02 mandates "length-prefixed JSON framing". The delivered control protocol v1 is newline-delimited JSON (`control-codec.ts:68`) with a 65,536-byte frame bound and a 2,000 ms response bound (`daemon.ts:21,28`; `feature-resident-daemon.md` "Control protocol v1"). The contract requires no reconciliation, so the record could silently contradict v1 or invent a v2 without a version-negotiation rule.
   Suggested remediation target: contract (criteria and proof)
   Suggested fix: require the record to state the framing relative to the delivered NDJSON v1 and the frame/response bounds, or explicitly decide a versioned successor with its version-negotiation and handshake rule.

3. [material] **contract** — contract `AC-03` / `PROOF-03`
   Gap: AC-03 classifies "every record family"; the ticket acceptance requires the async classification "explicit per record kind". A record that assigns four families but leaves individual kinds (e.g. `audit.reservation`, `ceremony.step`, `steering.completion`) unassigned would pass AC-03 and fail the ticket. AC-03 also drops `doc-distribution` from the async class.
   Suggested remediation target: contract (criteria and proof)
   Suggested fix: require an explicit assignment for every delivered record kind (a complete family-to-kind mapping table), restore `doc-distribution` in the async class, and make PROOF-03 check the mapping.

4. [material] **contract** — contract goal, `AC-03`, `AC-04`, `AC-05` vs `doc/spec/features/feature-state-layer.md`
   Gap: the goal, AC-03 and AC-04 decide a durable WAL with periodic snapshots and in-memory reads, but no criterion requires the record to reconcile that with the state layer's delivered rule that the append-only ledger is the sole durable truth and the driver kinds are a disposable index (VFACT-02). The record could make snapshots a second durable truth or leave the WAL-to-ledger relationship unstated.
   Suggested remediation target: contract (criteria and proof)
   Suggested fix: require the record to state that the WAL is the sole durable truth and the snapshots and in-memory views are rebuildable projections, or explicitly supersede TDR-0004/the state-layer rule with the reopening rationale.

5. [useful] **contract** — contract `AC-13` and `PH-02-S02` vs `doc/decisions/00-register.md`
   Gap: no criterion requires the record to state its supersession or amendment relationship to TDR-0004 (state storage engine) and TDR-0022 (state scope), and PH-02-S02 asserts "the index row is the only publication surface" although the register's update rule replaces a superseded binding record's row. The record could amend TDR-0004's state-schema binding without a register update.
   Suggested remediation target: contract (criteria and work)
   Suggested fix: require the record to state its relationship to TDR-0004 and TDR-0022 (supersedes/amends/relates) and to update `00-register.md` when it supersedes a binding row; remove the "index row is the only publication surface" assumption.
   Non-material reason: this is material if TDR-0090 supersedes or amends TDR-0004's state-schema binding (the 00-register row must then change); it stays useful if the record only relates to TDR-0004 and the update rule is not triggered.

6. [useful] **contract** — contract `AC-13` / `PROOF-13` vs `doc/templates/decision-record-template.md`
   Gap: AC-13's front-matter list omits template-required fields (`created`, `last_updated`, `summary`, `service`) and does not enumerate the R2 required sections. The only automated check, the doc-distribution guard, verifies `ados_distribution` only, so a non-conforming record could pass AC-13.
   Suggested remediation target: contract (criteria and proof)
   Suggested fix: require every template-required front-matter field and the R2 section headings in order, or add a deterministic decision-record lint to the verify.
   Non-material reason: this is material if the record is authored only against AC-13's parenthetical and misses a template-required field or section; it stays useful while a human reviewer follows the full template at the PR.

7. [useful] **contract** — contract `PH-01` verify
   Gap: PH-01's only verify is `cite cmd-01` (`git diff --name-only`), which proves a file changed but not that the record covers AC-01..AC-12. The content acceptance is a manual self-check, so a wrong or missing decision area would still pass the phase verify.
   Suggested remediation target: contract (work)
   Suggested fix: replace or supplement PH-01's verify with a real gate (a decision-record lint, a section/area check, or a named reviewer sign-off), or declare the manual PROOF-01..PROOF-12 checks as the phase's verify.
   Non-material reason: this is material if a missing decision area could pass the phase gate unnoticed; it stays useful because the manual proofs and the human PR review are the actual acceptance path.

8. [useful] **contract** — contract `goal.docs` and `NG-05`
   Gap: `goal.docs` is `none` and NG-05 forbids `doc/spec` reconciliation while the record decides an architecture that changes the state layer and control protocol. The contract names no current-truth document to reconcile and no follow-up change explicitly.
   Suggested remediation target: contract (goal docs / non-goals)
   Suggested fix: name the spec pages the implementation changes (#489, #490) must reconcile, or state the deferral with those changes as the named follow-up.
   Non-material reason: this is material if the record's decisions would leave `doc/spec` contradicting implemented behavior with no named reconciliation; it stays useful because the record precedes implementation and AC-12 names #489 and #490 as the delivery changes.

9. [material] **contract** — contract `AC-09` / `PROOF-09`
   Gap: AC-09 omits three ticket-named requirements. The ticket's security item names "audit of client identity" and AC-09 omits it; the ticket's observability item names "outbox lag" and AC-09 omits it; the ticket's "append rate" is rendered as "append lag". The record following AC-09 would not decide the client-identity audit, the outbox lag, or the append rate.
   Suggested remediation target: contract (criteria and proof)
   Suggested fix: add the client-identity audit and the outbox lag to AC-09, restore "append rate", and make PROOF-09 check each one.

## Recording Path

All nine findings were accepted by the `review` family as RFIND-01..RFIND-09 (round 1, `pre-code-reader`). The round verdict is recorded with `jaiship review verdict GH-488 --reader pre-code-reader --round 1 --verdict fail` (NOT_READY). The `review` family's gated appends returned `state.lock.busy` intermittently while live `dispatch`/`queue add` processes ran; each finding was retried and landed once, and no finding was duplicated.

## Next Remediation Target

`@pm` reopens the `contract` state (the contract-author revises the facts, criteria, proofs and work), then the change re-enters `pre_code_read`. The material findings RFIND-01 (VFACT-04 group sharing), RFIND-02 (protocol v1 NDJSON/frame bound), RFIND-03 (per-record-kind classification), RFIND-04 (WAL/snapshot vs sole durable truth) and RFIND-09 (AC-09 omissions) block READY. RFIND-02/RFIND-03/RFIND-04/RFIND-09 name the `contract` flag; the PM's `contract classify GH-488 --confirm contract --role pm` is the mechanical escalation, not a delivery action.
