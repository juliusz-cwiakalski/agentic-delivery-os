# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-436
Date: 2026-12-06
Pause Required: yes

Reviewed artifact set: contract `chg-GH-436-contract.yaml` revision 31 (read directly, not through
the bounded renderer), `chg-GH-436-pm-notes.yaml`, `chg-GH-436-open-items.yaml` revision 5, ticket
#436 body and all three owner comments (read through `gh issue view 436`), design pack
`doc/planning/concepts/structured-change-artifacts/`, delivered `doc/spec/**` and `doc/guides/**`,
and the tree at `f9f2080ed`. Commands run: `lint change GH-436` (pass, 0 findings),
`preflight GH-436` (pass, 7/7 checks, 0 misses, 76 commands, 42 obligations),
`plan validate GH-436` (valid, tier full, readyForDevelopment true), the `#464` guard suite
(8 pass), the capsule conformance suite (5 pass), and the five-consumer command `cmd-01` (70
pass). Every load-bearing claim below was checked against the tree, not taken from the author.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Blocking gate (owner input)
The `environment-bound` flag is active (`contract:759`) and decision 61 point 4 makes the CI
workflow / test-configuration edit an owner gate with no default
(`doc/planning/concepts/structured-change-artifacts/14-review-decisions.md:889-890`;
`15-classification-and-rounds.md:72-74`). The typed open item is present and unanswered:
`chg-GH-436-open-items.yaml` revision 5, question ref 1, no `default`, `decisions: []`; the
ticket carries `blocked` and `human-input-needed`. Decision 61 says an owner gate "blocks the
change until the owner signs, and the signature is an event. Silence never clears it." This is
not a gate the reviewer may let stand, and the trivial-change override is unavailable (the change
alters behavior, touches a contract and the delivery workflow). Therefore: `Pause Required: yes`,
verdict `NOT_READY`, and the workflow stops for the owner's answer.

## Findings

### Critical

1. [critical] cross_artifact_consistency — contract `AC-36` (line 98), `PROOF-36` (line 294),
   `TC-36` (line 338), `PH-01-S01` (lines 372-374), `PH-01` handover (lines 392-394);
   `.opencode/agents/pm.md:303,368`; `.opencode/agents/acceptance-author.md:40`;
   `.opencode/agents/coder.md:39,128-142`; `.opencode/commands/run-plan.md:86`;
   design `12-deterministic-core.md:182`
   Gap: the remediation moved the acceptance work into `PH-01-S01`, inside the coder's phase,
   but the repository's own definitions require it before the coder starts. `pm.md:303` puts
   `@acceptance-author` in `test_planning`, and `pm.md:368` says the delivery handoff
   "delegate[s] first to `@acceptance-author` and wait[s] for its report" before `@coder`.
   `acceptance-author.md:40` says the author runs "before the coder's first delivery phase, as
   `@pm` or `/run-plan` delegates it". The design's delivery admission condition is "with
   `security` or `data`, the acceptance tests exist and their base leg is recorded"
   (`12-deterministic-core.md:182`). A step inside `PH-01` is after `@coder` has started, so the
   `data` add-on is still not discharged, and `test_planning` was completed without the suite.
   The proof is also not an execution-order proof: `PROOF-36`/`TC-36` read the capsule
   `step.done` events, but the `step` command is implemented in `PH-04-S01` (line 477-479) and
   `step handover`/`step done --handover` in `PH-05` (lines 491-512). `PH-01` cannot emit those
   events when its steps run; recording them retroactively after `PH-04` makes `occurredAt` the
   record time, not the work time, so a batched in-order record passes while the implementation
   could have run first. The coder's delegation list (`coder.md:128-142`) also does not name
   `@acceptance-author`; the only phase-level handoff rule (`coder.md:39`, `run-plan.md:86`)
   applies to a phase whose `executor` is not `coder`, and `PH-01` has no executor. `PH-01`
   additionally declares `handover.required: true`, but the handover capability arrives in
   `PH-05`, so the phase cannot satisfy its own declared close condition.
   Suggested remediation target phase: test_planning + specification + delivery_planning
   Suggested fix: keep the acceptance author where `pm.md:303,368` and
   `acceptance-author.md:40` put it — invoked by `@pm`/`/run-plan` before `@coder` — and make
   `AC-36` an admission/pre-delivery criterion (suite exists at its path, base run recorded red),
   not a `PH-01` step; delete `PH-01-S01` and the `step.done` ordering from `PROOF-36`/`TC-36`;
   and either introduce the handover before `PH-01` or drop `PH-01`'s `handover.required`.

### Major

2. [major] cross_artifact_consistency / plan_coverage — `AC-42` (line 120), `PROOF-43` (line
   301), `PH-13-S05` (lines 736-738)
   Gap: `AC-42` is "when the change is merged … the integration branch is checked once after the
   merge", but `PH-13-S05` places the recording in the last delivery phase, which runs before
   `pr_creation` (phase 11) and therefore before the merge. The observation cannot be made when
   the step runs; it is a post-merge/closeout fact. `PROOF-43` is `method: manual`, carries no
   test or command, and is `requiredForMerge: false`, so it is honest as a non-gating observation
   but cannot be checked at DoD either. The non-gating posture is acceptable; the placement is
   not.
   Suggested remediation target phase: delivery_planning (move the step) + test_planning (state
   the manual observation)
   Suggested fix: move the post-merge observation out of `PH-13-S05` into the closeout/post-merge
   procedure and keep `requiredForMerge: false`; remove `AC-42` from `PH-13`'s phase criteria if
   it cannot be evidenced there.

3. [major] system_spec_consistency / plan_code_area_coverage — `AC-33` (line 95), `PROOF-33`
   (line 291), `DEC-20` (line 228); `PH-12` paths (lines 675-688) and `goal.docs` (lines 10-30);
   live surfaces `packages/core/src/domain/dispatch-prompt.ts:59`,
   `packages/cli/src/commands/lint.ts:143`, `doc/overview/glossary.md:248,254`,
   `doc/quality/test-specs/test-spec-resident-daemon.md:158,288,305`,
   `test-spec-dispatch-engine.md:133`, `test-spec-loop-supervision.md:154`
   Gap: `AC-33` requires that no live phase caller remains, and `DEC-20` says the caller
   inventory covers "live definitions, live guides, current-truth pages, reference pages,
   registries and code". The plan declares `doc/spec/features/`, five guides, `AGENTS.md`,
   `.opencode/README.md`, the index, the command registry and the m6 command pages, but it
   declares no path for the live built lifecycle prompt (`dispatch-prompt.ts` still emits
   "`phase complete <ref> pr_creation`"), the `lint` remediation text (`lint.ts` still says
   "re-derive the document from phase list, or record the missing transition through phase
   complete"), the current-truth glossary (`doc/overview/glossary.md`), or the quality
   test-specs (`doc/quality/test-specs/**`). The new `retired-phase-callers.ts` check, scoped by
   `DEC-20` to code and current-truth pages, will flag them, and the coder cannot stage the fixes
   under the declared scope. `goal.docs` also omits `doc/overview/glossary.md`,
   `doc/quality/**`, and about ten current-truth `doc/spec/features/*` pages that still name the
   retired verbs (e.g. `feature-delivery-lifecycle.md`, `feature-quality-gates-and-pr.md`,
   `feature-merge-verify-deploy.md`, `feature-config-layer.md`, `feature-scheduling-engine.md`,
   `feature-autonomous-delivery.md`, `feature-resident-daemon.md`, `feature-status-digest.md`,
   `feature-result-contract.md`). The broad `doc/spec/features/` declaration covers the spec
   pages, but the explicit list that `plan_doc_update_coverage` reads is incomplete. The pending
   changesets (`.changeset/gh-227-commit-primitive-minor.md:14`,
   `.changeset/pm-notes-lint-minor.md:13`) are also live and name the retired family; `DEC-20`
   freezes only a "superseded changeset", not a pending one.
   Suggested remediation target phase: delivery_planning + specification
   Suggested fix: declare `packages/core/src/domain/dispatch-prompt.ts` and
   `packages/cli/src/commands/lint.ts` in `PH-09` (or `PH-12`/`PH-13`), declare
   `doc/overview/glossary.md` and `doc/quality/test-specs/` in `PH-12`, and add them (with the
   current-truth spec pages) to `goal.docs`; state in `DEC-20` whether pending changesets are
   frozen or updated.

4. [major] plan_coverage / cross_artifact_consistency — `PH-01` handover (lines 392-394),
   `PH-05` (lines 491-512), `AC-11` (line 73), `PH-02` paths (lines 399-412)
   Gap: `PH-01` declares `handover.required: true`, but `step handover`/`step done --handover` is
   introduced in `PH-05`, so the handover cannot be recorded at `PH-01`'s close. `PH-02`'s
   bundle must serve the `PH-01` handover (`AC-11`), but the handover store/draft is `PH-05` and
   the bundle builder (`packages/core/src/domain/context-bundle.ts`) is declared only in `PH-02`;
   `PH-05` names no path that edits the bundle builder. The phase order (id order, which the
   executor follows) puts `PH-02` before the handover capability it depends on. `AC-11`'s test
   `tests/behaviour/handover-served.test.ts` is owned by `PH-05`, after the bundle builder, but no
   phase declares the serving edit.
   Suggested remediation target phase: delivery_planning
   Suggested fix: move the handover store/draft before the first phase that requires it (or make
   `PH-01`'s handover optional until `PH-05` and remove the `handover.required: true` claim), and
   declare the bundle-builder edit for `AC-11` in `PH-05` or move `AC-11` to a phase after the
   handover store exists.

5. [major] cross_artifact_consistency — `DEC-18` (line 224), `DEC-26` (line 240),
   `PH-01-S01` (line 373), `PH-11-S01` (line 661); `coder.md:39,128-142`;
   `run-plan.md:86`; `schemas/contract.schema.json:76-77`
   Gap: the plan discharges authoring work by "step delegation" to `@acceptance-author` and
   `@toolsmith`, but the executor model is per-phase only (`executor` enum `coder`,
   `doc-syncer`, `acceptance-author`), and the coder's `<delegation>` list names only `@runner`,
   `@committer`, `@decision-advisor`, `@designer` and `@editor`. Neither `@acceptance-author` nor
   `@toolsmith` is listed, and `run-plan.md:86` only hands off a phase whose `executor` is not
   `coder`. The two step actions are prose-only; the intended delegation is not a modeled
   mechanism. If it is to work, the coder definition needs those delegation entries, and
   `PH-11`'s broad `.opencode/agents/` declaration would hide that edit without a step naming it.
   Suggested remediation target phase: specification + delivery_planning
   Suggested fix: use the design's per-phase `executor` for the acceptance author (or the
   pre-delivery handoff in `pm.md:368`) and a doc-syncer-style phase for `@toolsmith`, or add
   `@acceptance-author`/`@toolsmith` to the coder's delegation section and declare that
   `coder.md` edit in `PH-11`.

### Minor

6. [minor] plan_code_area_coverage — `PH-09` paths (lines 603-604), `PH-11` paths (lines
   654-658), `PH-02`/`PH-03`/`PH-04`/`PH-05`/`PH-06`/`PH-07`/`PH-08`/`PH-10` broad
   `tests/behaviour/` and `tests/checks/`
   Gap: the broad folders still hide undeclared edits from the retirement. The phase-family
   tests (`tests/behaviour/phase-transitions.test.ts`, `phase-envelope.test.ts`,
   `phase-completion-convergence.test.ts`, `phase-session-adoption.test.ts`,
   `defect-f4-phase-mirror.test.ts`) and the conformance pins (`tests/checks/agent-role-conformance.test.ts:20-37`,
   `doc-conformance.test.ts:142-183`, `lane-push-surfaces.test.ts:30`,
   `prompt-conformance.test.ts:72`, `changeset-lifecycle-guidance.test.ts:81`,
   `coordinator-sequence.test.ts:40-62`) all assert the retired name, but no step names them.
   `PH-11`'s `.opencode/agents/`/`.opencode/commands/` pair likewise hides any coder-definition
   delegation edit.
   Suggested remediation target phase: delivery_planning
   Suggested fix: name the phase-family tests and conformance pins in `PH-09`/`PH-11` (or add a
   step action that explicitly retires them), and name the coder definition in `PH-11` if its
   delegation list changes.

7. [minor] test_traceability / plan_coverage — `AC-41` (lines 111-119), `PH-13-S01` (lines
   724-726), `scripts/checks/ci-topology.ts:20-38,290-305`
   Gap: `AC-41` fault 2 says removing the new CI job turns "the CI job battery check" red, and
   `AC-41` requires "exactly its named check red". `PH-13-S01` says "add them to the CI topology
   job list", but "them" is ambiguous between the two new invariant checks and the new job. If
   the new job is added to `TS_JOBS`, removing it turns both `ci-topology` and the new
   `ci-job-battery` test red, violating the "exactly" predicate. The plan must disambiguate.
   Suggested remediation target phase: delivery_planning
   Suggested fix: state whether the new job is pinned in `TS_JOBS`; if it is, make fault 2 expect
   both checks red (or make `ci-job-battery` the sole pin), and say which check the fault targets.

8. [minor] cross_artifact_consistency — `chg-GH-436-pm-notes.yaml:390-407`
   Gap: the PM notes still describe the removed `PH-14` and name `PH-01-S04` as the concurrency
   rehearsal. The contract revision 31 removed `PH-14` and put the rehearsal at `PH-01-S05`; no
   pm-notes entry records the revision-31 remediation. The notes are stale relative to the
   contract and could mislead the coder/PM.
   Suggested remediation target phase: delivery_planning (PM note)
   Suggested fix: append a pm-notes note recording revision 31 and the closure of the 12
   iteration-1 findings, and correct the `PH-14`/`PH-01-S04` references.

### Nit

9. [nit] cross_artifact_consistency — `events.jsonl` at HEAD `f9f2080ed`
   Gap: the tree was not clean at review start. It carries one pre-existing command-owned
   `gate.outcome` event (sequence 55, `change.lint.v1`) and the gate run in this review appended
   sequence 56 (`change.preflight.v1`); both are uncommitted. This is iteration-1 nit 12,
   persistent.
   Suggested remediation target phase: delivery_planning (PM commit)
   Suggested fix: land the verdict and the command-owned events through the `commit` primitive.

10. [nit] spec_completeness — `AC-32` (line 94) and ticket "Done when: the bundle fetch rate is
    measured and reported, and starts near its target"
    Gap: `AC-32` reports the rate and caps amplification at 5x, but it does not name the target
    or the risk line. `DEC-17` (line 223) makes "above 10 percent" a risk and never a gate, so
    the omission is defensible, but the ticket's "starts near its target" signal is not stated in
    the criterion.
    Suggested remediation target phase: specification
    Suggested fix: state in `AC-32` or `DEC-17` that the 10 percent risk line is the reported
    target and that it is never a gate.

## Closure table for the twelve iteration-1 findings

| # | Iteration-1 finding | Status | Evidence |
|---|---|---|---|
| 1 | critical: `PH-14` runs last; acceptance not first; `PROOF-36` only a graph edge | **Still open (transformed)** | `PH-14` is gone and `PH-01-S01` is first (`contract:372`), but the acceptance work is inside the coder's phase, not before the coder as `pm.md:303,368` and `acceptance-author.md:40` require; `PROOF-36`/`TC-36` read `step.done` events that `PH-04`/`PH-05` introduce (`contract:477-479,491-512`) and prove record order, not execution order. See Finding 1. |
| 2 | major: `AC-21` owned by no phase | Closed | `PH-02` criteria include `AC-21` (`contract:398`); `TC-21` is `tests/behaviour/context-bundle-ref-reviewer.test.ts` (`contract:323`). |
| 3 | major: testkit conformance registry undeclared | Closed | `packages/testkit/src/conformance/capsule.ts` and `tests/conformance/capsule-events.test.ts` are declared in `PH-01` (`contract:365-366`); the registry has 13 entries and `PH-01-S03` adds the two (`contract:379`). |
| 4 | major: four live guides + `definition-of-done.md` undeclared; milestone frozen set undefined | Closed as stated; residual broader gap | Five guides declared in `PH-12` (`contract:681-685`) and `goal.docs` (`contract:25-29`); `DEC-20` (`contract:228`) names the frozen set. The broader inventory still misses `doc/overview/glossary.md`, `doc/quality/**`, `dispatch-prompt.ts` and `lint.ts` (Finding 3). |
| 5 | major: `environment-bound` and decision-61 owner gate | Closed as a record; gate still blocks | Flag active (`contract:759`), add-ons `AC-40/41/42` and `PROOF-41/42/43` (`contract:102-120,299-301`), owner gate open at `open-items` ref 1; unanswered, so `Pause Required: yes`. |
| 6 | major: no rebuild after exported-symbol changes | Closed | `PH-01-S06` (`contract:387`), `PH-13-S04` (`contract:733`) and the `verify-on-base` note (`contract:771`); `pnpm build` is absent from the allowlist (`.jaiship/config.yaml:173-180`) and `pretypecheck` rebuilds (`package.json:26`). Every symbol-changing phase has a `typecheck` verify. |
| 7 | minor: `DEC-21` reverses decision 56 without a citation | Closed | `DEC-21` (`contract:230`) cites decision 56 and states why the deferral is lifted. |
| 8 | minor: `goal.docs` omits `feature-event-taxonomy.md` | Closed | `goal.docs` includes it (`contract:24`). The wider `goal.docs` gaps are Finding 3. |
| 9 | minor: `batch-delivery.sh` typo | Closed | `VFACT-21` (`contract:162`) uses `scripts/batch-deliver.sh`; the `pm-notes:529` mention is a historical note, not the inventory. |
| 10 | minor: broad folder declarations hide undeclared edits | **Still open (reduced)** | `PH-13` is narrowed to exact files (`contract:705-722`) and `PH-01` is exact (`contract:350-370`), but `PH-02`-`PH-10` keep broad `tests/behaviour/`/`tests/checks/` and `PH-11` keeps `.opencode/agents/`/`.opencode/commands/`; the phase-family tests, conformance pins and coder delegation edit are unnamed. See Finding 6. |
| 11 | nit: final prompt-required count/tail unspecified | Closed | `DEC-29` (`contract:246-247`) declares 39 names with `review` last; the base set is 36 with `sync` last (verified in `packages/cli/src/help/prompt-required-commands.ts`). |
| 12 | nit: uncommitted command-owned `events.jsonl` | **Still open (persistent)** | `git status` shows the modified log; sequences 55 and 56 are uncommitted. See Finding 9. |

## Judgment calls and evidence

- **The owner gate blocks readiness; it is not a class the reviewer may let stand.** Decision 61
  point 4 and `15-classification-and-rounds.md:72-74` make a CI workflow or test configuration on
  an obligation's watchlist an owner gate with no default; the gate is typed and unanswered, and
  the ticket is labelled `blocked`/`human-input-needed`. The DoR is a hard gate and the
  trivial-change override is unavailable. `Pause Required: yes`.
- **The acceptance-first order is now correct at the phase level, but the mechanism and proof are
  wrong.** `PH-14` is gone and `PH-01-S01` is the first step of the first phase, so an executor
  that reads phases in id order and steps in declared order runs it before the other steps. But
  the repository's definitions put the acceptance author before the coder (`pm.md:303,368`;
  `acceptance-author.md:40`; design `12-deterministic-core.md:182`), and the proof's `step.done`
  observable is unavailable during `PH-01` and records append time, not work time. This is the
  remediation's own break: moving the work into the coder's phase to satisfy executor ordering
  contradicts the agents that are supposed to run it.
- **`AC-40` is a real proof of the environment-bound job battery, but it is not the full CI
  topology.** The five vectors (`contract:106-110`) match real jobs in `.github/workflows/ci.yml`
  (`ts-typecheck`, `ts-test`, `ts-invariants`, `ts-aggregate`), and `TC-40` is a checkable test.
  The "exact battery" is the five jobs the change's commands mirror, not all 17 TS jobs; the
  "no other job is added or removed" clause is enforced by the new test, not by `ci-topology.ts`
  (which does not reject extra jobs). The owner gate, not the criterion, is the blocker.
- **`AC-41` is a checkable bounded mutation battery, with one ambiguity.** `TC-41` names a test
  that applies five faults in temporary copies; the faults map to the two new invariant checks
  and the new CI-battery test. The "exactly its named check red" predicate is fragile for fault 2
  if the new job is pinned in `TS_JOBS` (Finding 7). The battery is a real proof of the
  environment-bound add-on, not a substitute for it.
- **`AC-42`'s non-gating posture is honest, but its placement is not.** A post-merge observation
  cannot gate the merge; `method: manual`, `expectedOnBase: unknown` and
  `requiredForMerge: false` are consistent with that. But `PH-13-S05` is inside the last delivery
  phase, before `pr_creation` and the merge, so the step cannot perform the observation it
  records. The proof is also uncheckable at DoD because it names no command.
- **The new declarations are present and the required files exist.** `packages/testkit/src/conformance/capsule.ts`,
  `tests/conformance/capsule-events.test.ts`, `scripts/checks/ci-topology.ts`, the four new
  `tests/checks/*` files and the five guides are either on disk or declared in the right phase;
  the testkit registry is a 13-entry bijection with the base 13-kind vocabulary and `PH-01-S03`
  adds the two kinds. The gap is not these files; it is the live surfaces left out of the
  retirement (Finding 3) and the broad folders (Finding 6).
- **The build reasoning is sound.** The allowlist has six prefixes and no `pnpm build`
  (`.jaiship/config.yaml:173-180`); `pnpm typecheck` is allowed and triggers `pretypecheck`
  (`package.json:26`), which builds; `PH-01-S06` and `PH-13-S04` add explicit builds, and the
  `verify-on-base` note (`contract:771`) explains why `pnpm build` is an action, not a cited
  command. No symbol-changing phase lacks a build: `PH-01`-`PH-10` all carry `typecheck`, `PH-11`
  and `PH-12` change no TS export, and `PH-13` has the explicit build.
- **`DEC-26`, `DEC-29`, `DEC-21` and `DEC-20` are mostly right.** `DEC-29`'s final set is 39 with
  `review` last (36 Base, less `phase`, plus `context`, `step`, `workflow`, `review`), verified
  against `prompt-required-commands.ts`. `DEC-21` correctly cites decision 56. `DEC-20`'s frozen
  set now names milestone snapshot packs; the residual ambiguity is pending changesets (Finding
  3). `DEC-26`'s "steps in declared order" is not stated in `coder.md`/`run-plan.md` (they state
  phases in id order); the step order is implied by the array, not an explicit executor rule, and
  the proof built on it is weak (Finding 1).
- **Capsule v3 counts are right on the wire.** The base is 13 kinds / 5 writers
  (`packages/core/src/contracts/capsule.ts:45-63`), the fold is 10 inputs with `step.done` and
  `review.finding` `t3Only: true` (`capsule-fold.ts:59-70`), and the registry is 13 entries; +2
  kinds / +2 writers gives 15/7 and keeps the fold at 10. `TC-27` pins it. No finding.
- **The DoD rule is defined.** `AC-17` and `PROOF-17` carry decision 50's rule that every
  finding is `closed`, `withdrawn` or `accepted`; `AC-16` enforces the five-status lifecycle;
  `DEC-23` places the dod projection in `brief change`. `dod_defined` passes.
- **The two read-surface defects are correctly carried.** `AC-38` is still live:
  `packages/cli/src/commands/contract.ts:552-576` returns `sections.counts`/`sections.omitted`,
  and `packages/cli/src/output/contract-text.ts:334-337` still prints `none` for an omitted
  section; `PH-02-S04` and `PROOF-39`/`TC-38` fix and test it. `AC-39` is the `#464` guard:
  commit `1abb81877` is in history, `tests/behaviour/contract-plan-read-budget.test.ts` runs 8
  pass / 0 fail, and `PROOF-40` cites `cmd-02` with `expectedOnBase: green`. No finding.
- **The ticket was loaded, so the tracker-context facet is satisfied.** `gh issue view 436`
  returned the body, the milestone and all three owner comments; the preflight's typed-block step
  was skipped because its own tracker read failed, but this review read the ticket directly and
  did not assume the block away.
- **The tree was not clean at review start.** `events.jsonl` already carried an uncommitted
  `gate.outcome` (sequence 55) and the review's preflight appended sequence 56; the PM must land
  them with the verdict. This is a nit, not a DoR blocker, but the "tree clean" premise in the
  review brief is false.

Blocking findings: 1 critical and 4 majors, plus the unanswered owner gate. The change cannot
enter delivery until the acceptance-first mechanism is corrected, the post-merge observation is
re-sequenced, the retirement inventory is completed, the handover ordering is resolved and the
owner signs. Re-run this gate after revision.
