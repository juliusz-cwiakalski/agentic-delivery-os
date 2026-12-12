# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-495
Date: 2026-12-11
Pause Required: no

Reader: pre-code-reader (round 2, targeted re-review)
Contract revision: 27
Bundle: `sha256:0cd6b58e4db9159800cedffc2c88e3ead62f5245c25b369ef448503ee18fdffe`
Base read: `9b90f3484992705b9836ece7837879bca6233449` (`main-tools`)

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Reproduction (round 2)

Targeted re-review: each round-1 resolution was checked against the contract text
(revision 27) and the base, and the changed sections were attacked for new
inconsistencies. The four ticket outcomes still hold (failed-spawn recovery,
durable lane identity before a session, one-lane park isolation with a clean
park, landed-ref park clear).

Established on the base:

- Every declared command exists and is green on the base. `preflight GH-495`
  re-ran all 48 cited commands (including `pnpm typecheck`) at exit 0.
  Independently: census suites 54 pass, `dispatch-contract-invariance` +
  `worktree-seam-house-style` 25 pass, `dispatch-peak-isolation` +
  `dispatch-peak-watch` + `dispatch-peak-standing-park` +
  `merge-production-composition` 38 pass, `dispatch-worktree-lifecycle` +
  `dispatch-production-worktree` + `dispatch-resume-recovery` +
  `merge-landing` 51 pass, the six `dispatch-stop-*` suites 25 pass,
  `doc-conformance` 76 pass. `jaiship plan validate GH-495` = valid (`tier=full`).
- The exact-surface files the new record kind changes all exist and their tests
  are the declared census: `tests/fixtures/ports/v1-contract-inventory.json`,
  `tests/structure/content-inventory.test.ts`, `tests/fixtures/events/state-additivity-baseline.json`,
  `tests/structure/event-state-additivity.test.ts`, `tests/structure/cross-repository-contract.test.ts`;
  the two additivity tests compare the full `_RECORD_KIND`/`_PAYLOAD_SCHEMA`/`_KEY_PREFIX`
  constant set to the regenerated baseline.
- The base `dispatch-ledger.appendLedger` proceeds on a differing payload only
  when `immutable: false`; `appendDispatchLanePush`/`appendDispatchLaneSync`
  already pass `false`, and a lane-worktree family passing `false` cannot hit
  `state.write.failed` on a second provisioning append.
- `provisionLaneWorktree`'s create-path `rollback` unconditionally calls
  `removeWorktree(placement.worktreePath)`; the adoption arm must therefore
  track ownership, exactly as PH-01-S02 now states.
- `PRODUCTION_OPENCODE_ARGS` is `--standalone run --format json` (+ `--session`
  on resume), `HARNESS_MODE_SURFACES` is `--standalone` / `service start|restart|status|stop` /
  `--server / api`, `exactIdentityTargets` matches only the exact session id or
  `ticket-<REF>`, and `productionTerminateTree` signals `-pid` then the direct pid.
  VFACT-24 still holds: only `per-invocation-private-server` is composed.
- `hasDuplicateActiveParks` fails closed on two `parked` records for one ref, so
  `readQueueParks` returns `state.store.torn`; `standingPeakPark` filters
  `cause === "peak-window"` only.
- The production `const merge = { readConfig, createPorts }` handed to the edge
  as `EdgeOptions.merge` lives in `packages/cli/src/production.ts`; the edge only
  passes it to `createMergeCommandDefinition`, so an optional runtime member
  leaves `edge.ts` untouched.

Could not establish:
- A replay of the 2026-12-10/11 park-edge server death (host `/proc` and run
  logs are not repository state). The contract does not claim a replay; DEC-08
  records both mechanisms and what could not be reproduced.

## Resolution verification (RFIND-01..10)

- RFIND-01 (census files) — resolved. PH-01 declares
  `tests/fixtures/ports/v1-contract-inventory.json`,
  `tests/structure/content-inventory.test.ts` and
  `tests/fixtures/events/state-additivity-baseline.json`, and PH-01-S04
  regenerates them; the four-suite `census` command exists and is green.
  The new constants/schema/key-prefix and ledger exports are exactly what those
  gates pin.
- RFIND-02 (runnable new cases) — resolved. TC-04/05/06/08 now name
  `dispatch-peak-isolation`, `dispatch-peak-watch`,
  `merge-production-composition` and `dispatch-contract-invariance`, and the
  owning phase verify arrays run those suites. All commands exist and pass on
  the base; each new case is red on the base before its fix (no worktree record,
  no adoption, no group-content rule, no absent-session park, no release act).
  See RFIND-11 for one expected-red metadata inconsistency (not a missing case).
- RFIND-03 (adoption ownership) — resolved. NG-06, AC-02, PROOF-02, TC-02 and
  PH-01-S02 all state the adoption arm never enters the create-path rollback and
  a failed install/build leaves the adopted worktree registered and byte-identical.
- RFIND-04 (server-shaped predicate) — resolved. The rule is per-argv: `service
  start|restart|status|stop` or the `api` subcommand is never signalled;
  `--standalone`, `run`, `--server <url>`, `session`, `--format`, `--session`
  and `ticket-<REF>` stay targets. The group signal is decided by the group's
  contents, protecting the only composed default mode; TC-04 seeds the
  default-mode group with the shared server. See the assessed note below on the
  server-only wording.
- RFIND-05 (peak-window-only release) — resolved. DEC-06, PH-04-S01, AC-06,
  PROOF-06 and TC-06 filter `cause === "peak-window"`; owner-hold/liveness-stall
  are left byte-unchanged; dry-run/refused/no-park append nothing. See RFIND-12
  on the test scenario shape.
- RFIND-06 (investigation recorded) — resolved. DEC-08 records the two
  mechanisms, the evidence, and what could not be replayed; OQ-02 is answered;
  PROOF-04 uses real argv shapes. DEC-08 cites VFACT-24 and does not claim every
  mode is composed.
- RFIND-07 (flags/owner gate) — resolved. DEC-07 and OQ-01 match the confirmed
  `contract, thin-coverage, first-of-a-kind, irreversible`; `.changeset/**` is
  `irreversible`, not a protected surface, so no owner gate opens.
- RFIND-08 (append-only record) — resolved. API-01, DEC-01, PH-01-S01 and
  goal.scope all state `immutable: false`, one record per provisioning, newest
  read; a second append cannot hit `state.write.failed`.
- RFIND-09 (quality test-specs) — resolved. `goal.docs` and PH-05 include
  `test-spec-dispatch-engine.md` and `test-spec-merge-verify-deploy.md`, and
  PH-05-S01 records the new cases in their coverage rows.
- RFIND-10 (delivered seam/stop suites) — resolved at phase level. PH-02 verify
  cites `worktree-seam-house-style` and `dispatch-stop`; PROOF-09/TC-09 exist and
  are green on the base. See RFIND-13 for the adapter-level terminate suite.

## Findings

1. [useful] (RFIND-11) contract — `proofs[PROOF-07]`, `proofs.tests[TC-07]`,
   `work.phases[PH-01].steps[PH-01-S03]`, `notes[red-on-base-and-commands]`
   Gap: TC-07's case and PH-01-S03 add a "the worktree record is appended before
   the spawn" assertion, which is red on the base because the record kind does
   not exist; but PROOF-07 carries `expectedOnBase: "green"` and the
   red-on-base note lists TC-07 as green-on-base and says a red among TC-07..09
   is a defect to stop on. A coder writing the extended case first cannot tell
   an expected-red record-order assertion from a regression.
   Suggested remediation target: contract
   Suggested fix: state whether TC-WT-003's delivered order assertions stay green
   and the record-before-spawn assertion is a separate red case (TC-01 already
   covers the refused-write shape), or mark TC-07 red-on-base and drop it from
   the "stop on red" set.

2. [useful] (RFIND-12) contract — `proofs[PROOF-06]`, `proofs.tests[TC-06]`,
   `work.phases[PH-04].steps[PH-04-S01]`
   Gap: PROOF-06/TC-06 read as one store seeded with a standing `peak-window`
   park and a standing `owner-hold` (or `liveness-stall`) park of the landed ref.
   Two `parked` records for one ref violate `hasDuplicateActiveParks`, so
   `readQueueParks` fails closed (`state.store.torn`): the queue-family release
   act cannot read them, and any later admission on the torn store fails for a
   reason other than `dispatch.resume-parked`, so a same-ref seed proves nothing.
   Suggested remediation target: contract
   Suggested fix: make the owner-hold/liveness-stall assertion a separate
   scenario/store on its own ref (the cause filter is still proven by the
   separate peak-window scenario releasing and admitting), so no duplicate-active
   read and no contradictory later-resume assertion are required.

3. [useful] (RFIND-13) coverage — `work.phases[PH-02].verify`,
   `work.phases[PH-02].steps[PH-02-S01/S02]`
   Gap: PH-02 modifies the adapter terminate seam in
   `packages/adapters/src/harness/opencode.ts` (`exactIdentityTargets` /
   `signalTargets`) and the production seam in
   `packages/cli/src/production.ts`, but its verify omits
   `tests/behaviour/harness-opencode-resume-stream.test.ts` — the delivered
   suite that pins exact-identity TERM/KILL, "nothing else is signalled", and the
   absent-session answer. `dispatch-stop-*` injects a terminate double and does
   not exercise target selection, and `dispatch-peak-isolation` uses the peak
   fixture, so a target-selection regression is caught only at the phase-9
   `pnpm check`, not PH-02's gate.
   Suggested remediation target: contract
   Suggested fix: add `harness-opencode-resume-stream` to PH-02's verify (or a
   dedicated command that runs it), and state whether the `terminateTree.list`
   group reporting is an optional widening (keeping the delivered test doubles
   compiling) or a required one with the double declared.

No finding is material.

## Assessed points (no finding)

- Server-only identity and absent-session answer. The two clauses are reconcilable:
  a server-only exact-identity match yields no non-server target, so the
  `reaped === false` / "nothing matched" answer wins and the lane parks with
  `session-state-not-preserved` (RSK-03), while the signal "refuses rather than
  widening" means it never signals the server (AC-04). For a session with no
  non-server targets but a server still in its group the same absent-session
  answer wins and the server is never signalled. The wording could be tightened,
  but the behaviour is coherent and covered by AC-04/AC-05.
- Terminate seam implementability. The delivered `terminateTree` lists and
  signals by pid and cannot enumerate a group; the group-content rule therefore
  needs the seam to report each target's process group and to signal a pid
  without its group. PH-02 declares both files that own the seam
  (`opencode.ts`, `production.ts`) and PH-02-S01 explicitly requires reporting
  the target's process group and whether that group holds a server-shaped
  process, so the change is declarable within the plan. The undeclared test-double
  risk is captured in RFIND-13, not treated as a missing write path.
- Merge composition placement. The optional release act composes in
  `production.ts`'s `const merge = { readConfig, createPorts }` handed as
  `EdgeOptions.merge`; `MergeCommandRuntime` lives in `commands/merge.ts`; the
  edge only passes the runtime to `createMergeCommandDefinition`, so an optional
  member leaves `edge.ts` untouched.
- Declared write paths. Every declared path is needed: the new constants/schema/
  type and key builder change `dispatch.ts` and `contracts/index.ts`; the
  validator/append/read change `dispatch-ledger.ts`, `app/index.ts` and
  `core/src/index.ts`; the three census artifacts change as RFIND-01 requires;
  PH-02/03/04 paths match the seams they modify; PH-05 owns the seven doc pages.
  The changeset is the only `edit: add`.

## Required Before Delivery
- None material. The three useful findings (RFIND-11, RFIND-12, RFIND-13) are
  delivery-time clarifications the PM may route or accept; they do not reopen the
  contract gate.

## Next
`jaiship review verdict GH-495 --reader pre-code-reader --round 2 --verdict pass`
