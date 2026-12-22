# Readiness Review Iteration 3

Verdict: READY (the reader's assessment; the verdict event is NOT recorded in tool state, see "Verdict record")
Work Item: GH-614
Date: 2026-12-20
Pause Required: no

Reader: readiness-reviewer (pre_code_read, round 3)
Contract: revision 65, bundle sha256:be71b2ed0d33b4f6a5731e6e1a15d719168461f94819cea311f6929b66ae2d08
Tree read: 7febc0bcf (branch fix/GH-614/gate-battery-bound-and-timed-out-record). No source delta since
the round-2 verdict commit 99cfe297a outside doc/changes, so earlier source evidence is reused.
Shape: phased (5 phases); flags contract, thin-coverage, data, irreversible.
Scope: the round-2 findings plus the by-identifier delta from revision 35 to revision 65, widened to
every facet because the delta changes two interfaces (API-3, API-4) and two decisions (DEC-02, DEC-05).

## Round rule

The plain request `jaiship review rounds allowed GH-614 --reader pre-code-reader --round 3` answers
`allowed=no` ("the third round of a large change needs the goal or a decision to have changed in
between", packages/core/src/domain/review-rounds.ts:135-140). The PM's `--allow` run is the
ceiling-raise arm (packages/cli/src/commands/review.ts:763-797, commit 7febc0bcf). Before attesting,
this reader compared the goal and decisions sections across the two revisions: API-3 and API-4
changed, DEC-02 gained the atomic single-line append, the torn-line skip, the rehearsal and two
consequences, and DEC-05 gained a fifth consequence. The attested request (`--goal-changed`, a pure
read) answered `allowed=yes`, `ceiling=3`, and the round ran. Recorded as RFIND-22.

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

Notes: no material finding. RFIND-10 and RFIND-11 are reproduced as closed on revision 65, RFIND-12,
13, 14, 15 and 17 each have a matching edit, and the seven round-1 remediations are intact. The three
standing findings of this round are useful and block nothing.

## Reproduction

Established on this tree (reads and admitted commands):
- Acceptance obligation set of the stored revision 65 contract, by the shipped `parseContractValue`
  and `selectObligationRunTargets` in a scratch test under the per-change `.local` scope: base leg
  and candidate leg both select `PROOF-11 -> tests/acceptance/capsule-additive-keys.acceptance.test.ts`
  with `expectedOnBase red`. Round 2 read both legs refused. `--scope all` refuses on PROOF-08's gate
  slot ("not a policy vector"); no agent definition uses that scope.
- `jaiship plan validate GH-614` is valid, `readyForDevelopment=true`. `jaiship brief change GH-614`
  lists PROOF-01 to PROOF-07 and PROOF-09 to PROOF-14 as unproven. `jaiship blockers list GH-614`
  reports revision 4 with no open item. `jaiship contract classify GH-614` (writes nothing) still
  proposes `first-of-a-kind`.
- `pnpm typecheck` compiles the six packages, `tests/types` and one acceptance file
  (`tests/acceptance/tsconfig.verification-evidence.json` includes only
  `verification-evidence.acceptance.test.ts`), so PH-01's `cmd-typecheck` cannot trip on seams PH-02
  has not delivered yet.
- The handler the acceptance cases drive is exported on base (`createVerifyGatesQualityHandler`,
  packages/cli/src/commands/verify-gates.ts:774) and its runtime needs only `readAggregateCommand`,
  `runAggregate`, `readLocalSuites`, `readHeadSha` and the optional `capsule` port, so an
  assertion-failure red on base needs no symbol PH-02 adds.
- VFACT-02 now records `capsule.invalid-vocabulary` (packages/adapters/src/file/capsule.ts:220); the
  wrong code is absent from every served section.
- Conventions: gate obligations are stored as `command: {gate: <name>}` (31 across stored contracts,
  `requiredForMerge: false` since GH-541), and GH-541, 543, 569, 571, 576 and 591 each back one
  criterion with the non-required `ts-aggregate` obligation alone, as AC-06 now does. The Definition
  of Done counts required obligations only (packages/core/src/domain/change-brief.ts:352-354).
- DEC-02's concurrency fact, on this host (ext4): eight independent bun processes, each appending
  through one `appendFileSync` per record to one scratch file under `.local`, produced 3 200 lines of
  about 110 bytes and 480 lines of about 8 KiB with no torn or interleaved line.
- The two state roots the plan names are one directory: `createProductionComposer` binds
  `stateDirectory = roots.projectRoot` (packages/cli/src/production.ts:3667) and the
  repository-shared scope is derived from the same root (packages/core/src/app/state-scope.ts:477).

Not run: `lint change`, `preflight` and `obligation run` write state; the leg selection is reproduced
through the shipped selector instead.

Could not be reproduced from this lane: the ticket's lane-record figures (RFIND-07 stands); the
append rehearsal binds to a local ext4 host and says nothing about other filesystems.

## Prior findings against revision 65

| Finding | State in revision 65 |
|---|---|
| RFIND-10 undeclared pin | Addressed: `tests/behaviour/preflight-pass.test.ts` is a PH-03 path and step path, PH-03-S01 updates the seven-key list, `cmd-preflight-pass` is defined and cited in PH-03 and PH-05, PROOF-13 and TC-12 pin it |
| RFIND-11 empty acceptance set | Addressed and reproduced: TC-10 and PROOF-11 (`expectedOnBase red`) on the acceptance path; both legs select it |
| RFIND-12 false pass | Addressed: PH-01 verifies with `cmd-typecheck` only and records the base leg through `obligation run`; `cmd-acceptance` is cited in PH-03-S03 and PH-05-S01 |
| RFIND-13 wrong code | Addressed in VFACT-02 |
| RFIND-14 goal residue | Addressed: the PH-04 goal reads "updates the phrases TC-08 names, preserving every other required phrase" |
| RFIND-15 no rehearsal | Addressed in DEC-02, API-4, AC-02, PROOF-04, TC-04 and PH-02-S04; one residual on the rehearsal's design (RFIND-19) |
| RFIND-16 tool gap | Accepted by the PM |
| RFIND-17 criteria length | Addressed: eight criteria of 24 to 46 words; AC-04 split into AC-04, AC-06 and AC-07; AC-05 into AC-05 and AC-08; each has an obligation |
| RFIND-01 to RFIND-07 | Remain addressed: the changeset in PH-05, the baseline at 138 with PROOF-10, the owner flags active with the acceptance-author phase, the floor consequence in DEC-02, the carrier in AC-03 and PROOF-05, the pins and floor phrase in TC-08, VFACT-09 as recorded |
| RFIND-08, RFIND-09 | Accepted by the PM |

"Addressed" is this reader's reading of revision 65. In tool state RFIND-01 to RFIND-07 and RFIND-10
to RFIND-15 and RFIND-17 are still `raised`; resolving them belongs to the addressing role and
closing them to a verdict (see Verdict record and What remains).

## Findings

1. [useful|minor] plan_doc_update_coverage — contract#goal.docs, work.PH-04 paths (RFIND-18, `contract`)
   Gap: the new host-local store is documented nowhere that inventories such stores.
   doc/spec/features/feature-state-layer.md:196-199 and :204 carry one "is not a state record" bullet
   per store; `<projectStateRoot>/quality-gates-runs.jsonl` is of that class and the page is in neither
   `goal.docs` nor PH-04.
   Suggested remediation target: contract (goal.docs, PH-04 paths and PH-04-S01)
   Suggested fix: add the page with one bullet naming the file, schema `delivery.quality-gates.run.v1`,
   the single atomic append, the skipped torn trailing line and that it is repository-shared.

2. [useful|minor] decision_capture — contract#decisions.DEC-02, work.PH-02-S04, proofs.PROOF-04 (RFIND-19, `data`)
   Gap: the rehearsal is described as parallel writers appending through `recordRun`, a synchronous
   append; inside one test process those writers reach the file one after another, so the rehearsal
   cannot fail where the decision's fact is false.
   Suggested remediation target: contract (PH-02-S04, PROOF-04)
   Suggested fix: have TC-04's rehearsal spawn writer processes, or say that it covers sequential
   appends and the torn-line skip and that the per-write atomicity is a host property.

3. [useful|nit] process — packages/cli/src/commands/review.ts:770 (RFIND-22, `process`)
   Gap: see Round rule and Verdict record. Outside this change; a ticket must be filed if none tracks
   it.
   Suggested remediation target: PM (typed tooling item)
   Suggested fix: none in this change.

RFIND-20 and RFIND-21 were raised in this round and withdrawn. RFIND-20 stated the raise arm
imprecisely. RFIND-21's stored text lost two command references to a shell-quoting error on the
reader's side (backticks inside a double-quoted string ran two fragments as commands; one was the
verdict command, refused as the duplicate described below, so nothing was appended). RFIND-22 carries
the complete statement.

Not recorded as findings: the commands note still omits `cmd-preflight-pass` from its list, and
`words_per_criterion=46` (AC-03) sits six words over the lint guide of 40; both are warnings only.

## Verdict record

- Assessment: READY. No facet carries a material finding in this round and no pause flag exists.
- `jaiship review verdict GH-614 --reader pre-code-reader --round 3 --verdict pass` was refused with
  `commit.staging-blocked-untracked` at 01:28:04, and once more at 01:35 by the quoting error above.
  Nothing was appended either time; `events.jsonl` holds no round-3 verdict of this reader.
- Cause, reproduced: the verdict event key is derived from change, reader, round and verdict
  (packages/core/src/domain/finding-lifecycle.ts:720-727). The ceiling-raise arm builds its event with
  the same reader, round 3 and verdict pass (review.ts:770-776). A scratch run of `buildReviewVerdict`
  gives a real round-3 pass verdict the key `5767056f97cc334d`, equal to sequence 113 of
  `events.jsonl` (commit 7febc0bcf, payload iteration 3, verdict pass, artifact ceiling-raised,
  written before this round was read). The real verdict is therefore a duplicate append, nothing
  remains to commit, and the primitive reports that as `commit.staging-blocked-untracked`
  (packages/core/src/domain/commit-act.ts:404-412). The same run reproduces sequence 77 from round 2,
  fail.
- Not recorded as `fail`: that key is free and would land, but the evidence does not support it.
- State: `pre_code_read`. Its exit guard is the fact `noMaterialFinding`
  (packages/cli/src/production.ts:12764-12769), false while RFIND-01, RFIND-02, RFIND-03, RFIND-10 and
  RFIND-11 are open. A verdict closes only findings already resolved
  (packages/core/src/domain/finding-lifecycle.ts:665-687), so a recorded pass would not have closed
  them either.
- The capsule carries a round-3 pass verdict that predates the reading (sequence 113). Whether that
  event is read as this round's verdict by a later fold was not established from this lane.

## What remains, for the PM or the owner

- The round-3 verdict is unrecorded, and no transition of this reader can record it. Only a round-3
  `fail` would land; the evidence does not support it.
- Five material findings are open in tool state: RFIND-01, RFIND-02, RFIND-03, RFIND-10, RFIND-11.
  By the exit guard's code they refuse `jaiship workflow next GH-614` (read from
  packages/cli/src/production.ts:12764-12769; the command was not run). This reader's reading is
  that revision 65 addresses each.
- The usual route does not close them here. `review finding resolve` belongs to the addressing role
  and keeps the finding open (packages/core/src/domain/finding-lifecycle.ts:119, :305, :536-577);
  only a verdict closes a resolved finding (:665-687), and that verdict is the blocked write. A
  material finding is accepted by the CEO alone (:591-598), from `raised`:
  `jaiship review finding accept GH-614 RFIND-<nn> --by ceo --reason "<text>" --expires <YYYY-MM-DD>`.
  Withdrawing them would be false to the history: each was real when raised.
- So the choice is the owner's: the CEO accepts the five with a reason and an expiry, or RFIND-22 is
  repaired in the tooling first, after which the contract-author resolves each finding and the
  verdict is recorded.
- The `first-of-a-kind` proposal (RFIND-08) is still neither confirmed nor removed.
- RFIND-22 needs a tooling ticket if none tracks it.

No further pre-code round is available (ceiling 3 reached).
