# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-542
Date: 2026-12-15
Pause Required: no
Reader: pre-code-reader (round 1 of a ceiling of 3)
Contract: chg-GH-542-contract.yaml revision 3, bundle sha256:83f26246…7c9895 (state read as `pre_code_read`)
Shape: phased; flags active: contract, environment-bound, first-of-a-kind, thin-coverage, security, data, irreversible, protected-path
Plan source: `jaiship plan validate GH-542` → `verdict=valid artifact=yaml:chg-GH-542-contract.yaml tier=full readyForDevelopment=true`

Pause is not required: a ticket-faithful revision (mount the production doctor, RFIND-02) needs no human
input and the PM can drive it. Deferring ticket AC-3's doctor clause instead requires the owner's recorded
acceptance (an owner gate) before round 2. RFIND-01's resolution changes a delivered decision (GH-518
DEC-04, the `shards=` freshness verdict) and TDR-0090 D1/C-10: route it as a `system` decision — a decision
record or a scoped supersession authored through `@decision-advisor` — recorded as a DEC in the contract.

## Lifecycle note (read this first)

Capsule event 18 and commit `56d0dc011 fix(workflow): record pre_code_read complete` landed at
2026-12-15T20:49:14Z, before any reader round existed: a `jaiship workflow next GH-542` call used as a
status check recorded the completion because the delivery admission guard
(`packages/core/src/domain/workflow-state.ts:439`, "no reader round is open") passes for an unread change.
`jaiship workflow status GH-542` is the read that shows state without advancing it. This round is therefore
the gate's actual first read, taken with the lifecycle already in `delivery`. No code has been written
(branch diff vs `b9a28c425` before this round: the three change-folder files only). On NOT_READY the PM
reopens `contract` naming the blocking finding; the change re-enters `pre_code_read`; round 2 is requested
with `jaiship review rounds allowed GH-542 --reader pre-code-reader --round 2` (earned by this round's
material findings). Recorded as RFIND-10 (process, useful, outside the change's scope; a ticket must be filed).

## Reproduction (what was established, and what was not)

Established:

- Ticket read with `gh issue view 542` (OPEN; bug, change, priority:high; milestone M6 #7). Title, the three
  scope items and AC-01..05 match the contract's intake note. The bundle serves no ticket section (RFIND-11).
- "no resident state service is live: using the offline O(1) file path" was printed on stderr by every
  `jaiship` call of this session (about 45 calls) — the ticket's offline-path notice, reproduced.
- `jaiship context bundle GH-542 --for pre-code-reader --ref GH-542 --json` → `timing.totalMs: 7821`
  (ticket: 7.4 s median for one offline `context bundle`).
- `bun test tests/behaviour/state-service-process.test.ts -t "ensure migrates once"` → 1 pass, 25 expects on
  base. The GH-518 RFIND-13 pin (`tests/behaviour/state-service-process.test.ts:446-507`) establishes by
  execution that `ensure` migrates once and never starts the service, and that one post-migration append
  flips `status.shard` back to `not-migrated` while `ensure` re-migrates with `snapshotsWritten: 1`.
- Code read: `packages/cli/src/service-main.ts` 418-612 and 876-1075; `packages/core/src/app/daemon-runtime.ts`
  106-125 and 422-460; `packages/core/src/domain/daemon-supervisor.ts` 39-55; 
  `packages/core/src/app/state-service-supervisor.ts` 27-47; `packages/cli/src/daemon-compose.ts` 993-1059;
  `packages/cli/src/commands/install.ts` 188; `packages/cli/src/edge.ts` 6795-6800;
  `tests/behaviour/state-service-lane-independence.test.ts` 1-70; the current-truth suite 1-100 and 418-462;
  `doc/spec/features/feature-resident-daemon.md` 29-37; `feature-state-layer.md` 121-137;
  `feature-doctor.md` 52-54 and 148; TDR-0090 line 661; `commands/state.md` 277-290.
- `jaiship --help` lists no `doctor` family; `grep -n -i doctor packages/cli/src/production.ts` → no match.
- `jaiship install --help`: `--stop-daemon` stops a live daemon before the swap; no restart is offered.
- `jaiship contract classify GH-542` (read) and `jaiship blockers list GH-542` → `revision 0`.
- Every path the six phases declare exists on base (14 checked); CI gates `ts-typecheck` (297),
  `doc-distribution-guard` (49) and `ts-aggregate` (494) exist in `.github/workflows/ci.yml`.
- VFACT-01, 02, 09, 10, 11 and 16 line references spot-checked and accurate.

Not checked, and so not assumed:

- `jaiship state service status` (the ticket's `not-running` and `shards=not-migrated` observation) was not
  run: it is outside the command-policy allowlist read at the merge base
  (`bun test`, `bun run scripts/checks`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `git diff`).
- `state.service.unavailable` on `contract set` is a write and was not reproduced.
- The upgrade wrapper is not in this repository (no `systemctl` call under `scripts/` or in `install.ts`), so
  its daemon restart is taken from the ticket's text only (RFIND-03).
- First-start migration duration on the real store is unmeasured; the 5,000 ms bound is unverified (RFIND-03).

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

test_traceability passes structurally: AC-01..07 each carry a proof (PROOF-01..08) and a test case
(TC-01..07), all `requiredForMerge`. The missing append-between-starts vector is charged to RFIND-01.
plan_doc_update_coverage and plan_code_area_coverage carry no material finding; RFIND-05 and RFIND-07 are
their non-material notes. dod_defined passes: AC-05 plus the proofs define a testable Done.

## Findings

Recorded through `jaiship review finding add-batch` in three commits: `854b116a2` (RFIND-01..03),
`fa0833d3c` (RFIND-04..10), `f943fc118` (RFIND-11). One root cause per finding.

1. [material|critical] spec_completeness, cross_artifact_consistency, system_spec_consistency, ac_quality, plan_coverage — RFIND-01 (design) — contract DEC-03, DEC-02, API-2, AC-01, AC-03, AC-04, PROOF-05, VFACT-10, OQ-04
   Gap: The contract treats `shardActivation` as a one-time has-been-migrated verdict; the delivered function
   (`packages/cli/src/service-main.ts:531-545`, comment at 528) is a freshness verdict that returns
   `not-migrated` once any append moves the ledger head. Established by the executed pin at
   `tests/behaviour/state-service-process.test.ts:487-502`. On the owner's active store: every start after an
   append re-enters `migrateShard`; the new install-status shard line and the doctor's
   `state.shard-not-migrated` fail permanently with a fix hint that cannot fix it; AC-01's postcondition
   ("status reports running=true and shard migrated") cannot hold; the pre-migration backup can be rewritten.
   AC-04 and PROOF-05 test the second start only with no append between starts, so all gates pass while ticket
   AC-04 ("migrated once") and the ticket's own reported symptom stay unresolved.
   Flag escalation: `contract` (pm).
   Suggested remediation target: contract
   Suggested fix: Decide what "migrated" means for the first-start trigger (marker presence and consistency
   rather than snapshot freshness) and what install status and doctor report for a fresh-but-appended store;
   amend GH-518 DEC-04 and the `feature-state-layer.md` line 133 sentence; add an append-between-starts vector
   to AC-04, PROOF-05 and TC-05; declare `tests/behaviour/state-service-process.test.ts` in the phase paths.

2. [material|major] spec_completeness, cross_artifact_consistency, decision_capture — RFIND-02 (contract) — contract OQ-01, DEC-02, AC-03, PROOF-04, VFACT-08
   Gap: Ticket scope item 2 and AC-3 require the doctor to report service and shard state and name the fix.
   The production binary registers no doctor (`jaiship --help`; no doctor reference in `production.ts`;
   `feature-doctor.md` 54 and 148, with a regression test pinning its absence). TC-04 proves the check only on
   a composed runtime the product never assembles, and OQ-01's default keeps it that way, so the gates would
   pass with the doctor clause unobservable on the owner's host. Descoping an explicit ticket criterion through
   an open-question default is a decision the owner has not made.
   Flag escalation: `contract` (pm).
   Suggested remediation target: contract
   Suggested fix: Either mount the production doctor in this change (declare its paths and the regression test,
   extend AC-03 to prove it through the production composition) or record the owner's explicit acceptance of the
   deferral with the follow-up ticket.

3. [material|major] spec_completeness, ac_quality, plan_coverage — RFIND-03 (environment) — contract AC-01, AC-02, API-1, DEC-01, PROOF-01, PROOF-08, VFACT-02, note `declared-constants`
   Gap: Ticket AC-01 and AC-02 are host-level claims resting on a chain the contract neither records nor
   verifies: `install` stops the daemon and never restarts it (`install.ts:188`); the restart belongs to an
   out-of-repository wrapper; no VFACT states it; PROOF-08 declares host systemd unproven. Readiness (lock
   live, socket reachable, or shard migrated) and the action on the 5,000 ms start timeout are undefined, no
   fact bounds first-start migration on the real store (7.4 s median for one offline read in the ticket), and
   DEC-01 makes an ensure failure fail daemon start under `Restart=on-failure` with the default
   `KillMode=control-group` (`daemon-supervisor.ts:39-55`).
   Flag escalation: none (`environment` names no flag). The tool routes this category to the coder; the fix
   belongs in the contract.
   Suggested remediation target: contract
   Suggested fix: Record the install-to-daemon-restart chain as a verified fact or an explicit owner-side
   assumption; define readiness and the timeout action in AC-01 and API-1; bound first-start duration with a
   fact or keep the first-migration wait unbounded; add an owner-run post-install verification as step evidence.

4. [useful|minor] cross_artifact_consistency — RFIND-04 (contract) — contract DEC-04 (line 89), note `scope-and-compatibility`, PH-01, PROOF-08
   Gap: Four places say the owner flags "remain proposed and await owner confirmation"; `flags.active` and
   capsule event 13 record all eight confirmed. Owner gates are not yet materialized (`blockers list` →
   revision 0); the guide requires `blockers sync` and owner signatures before completion.
   Suggested remediation target: contract — say "confirmed", cite event 13; PM: `blockers sync` before completion.

5. [useful|minor] plan_code_area_coverage — RFIND-05 (coverage) — contract PH-02-S00
   Gap: The thin-coverage baseline runs two suites; five more exercise code the change alters.
   Suggested remediation target: contract — run every touched suite green before the first edit (GH-544 tracks
   the write-time impact scan).

6. [useful|minor] plan_coverage — RFIND-06 (contract) — contract PH-05-S01, PH-06-S02, AC-02, AC-06
   Gap: The current-truth suite pins "signals no service process" (`…current-truth.test.ts:95`); PH-05 must
   narrow that sentence while only PH-06 may edit the test and PH-05's `cmd-docs` expects exit 0.
   Suggested remediation target: contract — state the retention constraint or move the pin edit ahead of the verify.

7. [useful|minor] decision_capture, plan_doc_update_coverage — RFIND-07 (design) — contract DEC-01, API-1, AC-06
   Gap: DEC-01 amends TDR-0090 D1 and C-10 (line 661) and contradicts `commands/state.md` 277-290; neither is in
   `goal.docs` or PH-05, and no scoped supersession is recorded (precedent: TDR-0092 D-1).
   Suggested remediation target: contract — add the decision-register and reference-page paths, or record the
   supersession through `@decision-advisor`.

8. [useful|minor] ac_quality — RFIND-08 (data) — contract DEC-03, API-2, AC-07, NG-04
   Gap: The backup write guard, `backupPath` representation (relative vs absolute against NG-04), the writer
   and file mode, and partial-file cleanup are unspecified for an acceptance suite written first.
   Suggested remediation target: contract — state each in DEC-03 and AC-04.

9. [useful|nit] ac_quality — RFIND-09 (design) — contract API-1, AC-02, DEC-01
   Gap: The lifecycle stop is defined for drain only; the `immediate` stop mode (`daemon-compose.ts:993`, `1059`)
   is unstated.
   Suggested remediation target: contract — state whether the service stops, or stays, on an immediate stop.

10. [useful|minor] process — RFIND-10 — `packages/core/src/domain/workflow-state.ts:439`
    Gap: The admission guard completed `pre_code_read` before any reader round (see Lifecycle note). Outside the
    change's scope; a ticket must be filed. Action for the PM: reopen `contract` on this verdict.

11. [cosmetic|nit] process — RFIND-11 — `jaiship context bundle` (build b9a28c4)
    Gap: The bundle printed a manifest without section bodies, omits the `notes` section its `readBy` offers the
    reader, and serves no ticket section. Outside the change's scope; a ticket must be filed.

## Checks that passed

- Ticket fidelity of scope: the three scope items and AC-01..05 are each carried by a contract criterion
  (AC-01..05), apart from the two material gaps above.
- Security and data acceptance: AC-07 and PROOF-08 require the suite first (PH-01, executor
  acceptance-author, `dependsOn: []`), expected-red on base, covering backup-before-first-read, seeded-record
  preservation, lifecycle, visibility and the no-secret / no-absolute-path assertion.
- Changeset and gate ordering: PH-02..PH-05 cite no `ts-aggregate`; PH-06-S01 adds the five-package minor
  changeset before PH-06-S03 runs the aggregate, matching `changeset-precheck`.
- doc-syncer boundary: PH-05 edits only four `doc/spec/features` pages, inside the role's allowed surface.
- Rollback plan: present in note `scheduling-and-rollback` (revert the seam, the marker fields, the status and
  doctor contract, the pages, the acceptance test and the changeset; the ledger is never modified by backup).
- Flags and owner gates: all eight active; `irreversible` is map-derived from `.changeset/**` and `contract`
  from `packages/core/src/contracts/**`; `security`, `data`, `environment-bound`, `first-of-a-kind` and
  `protected-path` are confirmed by role rather than by a touched surface, which is the owner's call.
- Lane independence: the existing scan flags three literal tokens under `packages/core/src/app` and
  `packages/adapters/src/daemon`; an opaque optional port keeps it green.

## Next

`jaiship workflow reopen GH-542 contract --reason RFIND-01` (naming also RFIND-02 and RFIND-03), then revise,
then `jaiship review rounds allowed GH-542 --reader pre-code-reader --round 2`.
