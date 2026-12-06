# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-436
Date: 2026-12-06
Pause Required: yes

Reviewed artifact set: contract `chg-GH-436-contract.yaml` revision 36 (read directly from the
YAML, not through the bounded renderer), `chg-GH-436-pm-notes.yaml`, `chg-GH-436-open-items.yaml`
revision 5, ticket #436 body and labels through `gh issue view 436`, the design pack
`doc/planning/concepts/structured-change-artifacts/` (decision 61 and the classification table),
the live `.opencode` definitions, the live tests and test fixtures, `doc/spec/**`,
`doc/overview/glossary.md`, `doc/quality/test-specs/**`, and the tree at `792db56b9`, with the
PM's own note commit `33d9be2e7` landing during the review.

Commands run in this review: `jaiship lint change GH-436` (revision 36, 0 findings),
`jaiship plan validate GH-436` (`valid`, `tier=full`, `readyForDevelopment=true`), `jaiship
preflight GH-436` (`verdict=pass`, `checks=7`, `misses=0`, 79 commands, head `33d9be2e7`),
`git status`, `git log`, and targeted reads of every file named below. The preflight re-run
appended command-owned `gate.outcome` events 69 (`change.lint.v1`) and 70
(`change.preflight.v1`) to `events.jsonl`; the PM must land them with the verdict.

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

The `environment-bound` flag is active (`contract:825`). Decision 61 point 4 makes "a secret, a
deletion, or a CI workflow or test configuration on the watchlist of an obligation" an owner gate
with no default (`doc/planning/concepts/structured-change-artifacts/14-review-decisions.md:889-890`;
`15-classification-and-rounds.md:72-74`). The typed open item is present and unanswered:
`chg-GH-436-open-items.yaml` revision 5, question ref 1, no `default`, `decisions: []`. The ticket
carries `blocked` and `human-input-needed` (`gh issue view 436`). Decision 61 says an owner gate
"blocks the change until the owner signs, and the signature is an event. Silence never clears it."

This gate is not the only blocker. **Absent the gate, the verdict would still be NOT_READY**:
the critical CI-topology contradiction (Finding 1), the PH-11 `@toolsmith` mechanism (Finding 2),
the PROOF-36 proof defect (Finding 3) and the unowned AC-42 (Finding 4) are material on their own.
The PM cannot report the owner gate as the single blocking condition until those are remediated.
The trivial-change override is unavailable: the change adds behavior, touches a contract and the
delivery workflow.

## Findings

### Critical

1. [critical] cross_artifact_consistency / plan_code_area_coverage — `DEC-30` (`contract:262-263`),
   `AC-41` vector 2 (`contract:130`), `PH-13-S01` (`contract:784-786`), `PH-13` paths
   (`contract:756-782`); `tests/fixtures/pins/workflow-topology.json` (ci.yml job list),
   `tests/structure/ci-topology-pin.test.ts:17,47-75`, `tests/checks/merge-suite-discovery.test.ts:42,142-150`,
   `tests/checks/ci-checks.test.ts:671-694,815`, `tests/checks/namespace-gate-binding.test.ts:55`,
   `tests/checks/privacy-ci-wiring.test.ts:79`, `tests/checks/license-ci-binding.test.ts:109`,
   `scripts/checks/ci-topology.ts:20-37,291-300`
   Gap: `DEC-30` fixes the fault-2 ambiguity by keeping the new job out of `TS_JOBS` and calling
   `tests/checks/ci-job-battery.test.ts` its "sole pin". The claim is false. The live `ci.yml` job
   set is pinned exactly by `tests/fixtures/pins/workflow-topology.json` (the `ci.yml` job array
   holds the 24 delivered jobs) and asserted exactly by `ci-checks.test.ts:694,815`,
   `namespace-gate-binding.test.ts:55`, `privacy-ci-wiring.test.ts:79` and
   `license-ci-binding.test.ts:109`. Adding the new job makes all of those red unless they are
   updated. `tests/fixtures/pins/workflow-topology.json` and
   `tests/checks/namespace-gate-binding.test.ts` are declared by no phase, so the coder cannot
   stage the fix under the declared scope; `PH-13-S01` names only the aggregate-chain pins. If the
   exact-set tests are updated to include the new job, removing it in AC-41 fault 2 turns those
   checks red too, violating "exactly its named check red" (AC-41:127); if they are not updated,
   the unmutated tree is not green. This is the remediation's own break: moving the job out of
   `TS_JOBS` did not move it out of the other pins.
   Suggested remediation target phase: delivery_planning + specification
   Suggested fix: declare `tests/fixtures/pins/workflow-topology.json` and
   `tests/checks/namespace-gate-binding.test.ts` in `PH-13`, and state in `DEC-30`/`AC-41` how the
   exact-set pins treat the new job: either add it to a declared `NEW_JOBS` set excluded from the
   exact-set equality and name that in fault 2, or add it to `TS_JOBS` and make fault 2 expect both
   `ci-topology` and the battery check red. The "sole pin" sentence must go.

### Major

2. [major] cross_artifact_consistency / plan_coverage — `DEC-18` (`contract:238-239`), `PH-11`
   (`contract:688-713`), `PH-11-S01` (`contract:703-705`), `PH-12` `executor: doc-syncer`
   (`contract:750`); `.opencode/agents/pm.md:368` and step 6, `.opencode/agents/coder.md:39`,
   `.opencode/commands/run-plan.md:86`
   Gap: the acceptance half of iteration-2 finding 5 is closed, but the `@toolsmith` half is still
   prose-only and is contradicted by the executor model. `PH-11` declares no `executor`, and
   `coder.md:39`/`run-plan.md:86` say "a phase without `executor` runs the coder"; the PM's step 6
   invokes `@coder` for "all remaining phases" and never names `@toolsmith`. `DEC-18` and
   `PH-11-S01` say the PM dispatches PH-11 outside the coder's run, but `pm.md` contains no
   `@toolsmith` instruction (grep: no occurrence) and the coder's delegation list names only
   `@runner`, `@committer`, `@decision-advisor`, `@designer` and `@editor`. A coder following its
   own definition runs PH-11, including the `.opencode` agent/command edits, which AGENTS.md says
   must go through `@toolsmith`. The phase that edits `pm.md` is also the phase that would have to
   add the dispatch instruction, which is circular for the run that needs it.
   Suggested remediation target phase: delivery_planning + specification
   Suggested fix: state the PM invocation explicitly (dispatch `@toolsmith` for PH-11, then start
   the coder at PH-12 with `execute phase 12` or an equivalent), and make that dispatch legible to
   the PM before PH-11 runs (a `pm.md` line landed in an earlier phase, a pre-delivery act like the
   acceptance suite, or a `handoff`/`dispatch` field the executor model reads). Do not leave
   `PH-11` with no `executor` and rely on its step prose.

3. [major] cross_artifact_consistency / test_traceability — `AC-36` (`contract:112`), `PROOF-36`
   (`contract:310`), `TC-36` (`contract:354`), `DEC-26` (`contract:254-255`); `.opencode/agents/pm.md:303,368`;
   `.opencode/agents/acceptance-author.md:40,57-59`; `PH-01` paths (`contract:366-368`),
   `PH-01-S02` (`contract:388-390`)
   Gap: the mechanism is now in the right place: `AC-36` is an admission criterion, the PM's step 6
   delegates to `@acceptance-author` before `@coder`, `acceptance-author.md:40` says the author runs
   before the coder's first delivery phase, and `PH-01-S01` is gone. But the proof does not
   establish the criterion. `PROOF-36` says "the oldest commit on the change branch carries the
   acceptance suite path"; the change branch already carries the artifact commits (`33f3b7e9b`,
   `88d6b182a`, `775041658`, `792db56b9`), so the literal "oldest commit" is not the acceptance
   suite. The predicate then says "no commit older than it carries a file under packages/ or
   scripts/" but never says the suite commit itself carries no implementation file, so a coder that
   created the suite and an implementation file in one first commit passes. The proof also cannot
   tell the PM's act from a coder self-service commit. Finally, `DEC-26` says "the coder's first
   commit stages the file the PM's act created", while `acceptance-author.md:59` has the acceptance
   author commit the tests; both cannot be true, and if the author commits them the coder's first
   commit stages nothing for that path. `pm.md:303` still places the act in `test_planning`, which
   is marked complete (`pm-notes:7`) with no suite on disk (`tests/acceptance/` does not exist),
   while `DEC-26` moves it to admission.
   Suggested remediation target phase: specification + test_planning
   Suggested fix: define the observed commit as the first delivery commit (for example, the oldest
   commit on the branch after the `delivery_planning` completion), assert its file set is the
   acceptance suite plus the contract criteria and contains no `packages/` or `scripts/` path, and
   cite the acceptance author's commit hash from its report. Align `DEC-26` with
   `acceptance-author.md`: the author commits the suite; the coder's first commit is implementation.

4. [major] plan_coverage — `AC-42` (`contract:134`), `PROOF-43` (`contract:317`), `PH-13` criteria
   (`contract:754`)
   Gap: `AC-42` is correctly out of `PH-13` (it is not in the phase criteria) and `PROOF-43` is
   honestly `method: manual`, `expectedOnBase: unknown`, `requiredForMerge: false`. But no phase,
   step, note or closeout entry now covers the criterion. The contract says the observation is
   "recorded once in the change's closeout notes"; the contract and the pm-notes define no closeout
   home, and no phase or note declares who writes it or when. `plan_coverage` therefore leaves one
   criterion unowned. The non-gating posture is acceptable; the missing home is not.
   Suggested remediation target phase: delivery_planning
   Suggested fix: add a declared closeout declaration (a `notes:` entry read by the PM, a
   `closeout` step, or a pm-notes closeout entry) that names the post-merge observation, its one
   record, and that it gates nothing; keep `PROOF-43` non-gating.

### Minor

5. [minor] cross_artifact_consistency — `AC-08` (`contract:84`) names `PH-01-S01` as its step example,
   but `PH-01-S01` was deleted and the phase's steps now start at `PH-01-S02` (`contract:388`).
   Gap: a criterion cites a step identifier that no longer exists; a test author may copy it.
   Suggested remediation target phase: specification
   Suggested fix: use `PH-01-S02` or a generic `PH-<nn>-S<nn>` example.

6. [minor] plan_code_area_coverage — six paths are declared `edit: add` in two phases, after the
   first phase has already created them: `packages/core/src/contracts/workflow.ts`
   (`PH-01:372`, `PH-09:631`), `packages/core/src/domain/context-bundle.ts` (`PH-02:413`,
   `PH-05:519`), `packages/cli/src/commands/step.ts` (`PH-04:485`, `PH-05:521`),
   `packages/core/src/domain/change-brief.ts` (`PH-03:455`, `PH-06:548`),
   `packages/core/src/domain/workflow-state.ts` (`PH-04:481`, `PH-09:630`) and
   `tests/behaviour/bundle-measures-amplification.test.ts` (`PH-02:430`, `PH-13:768`).
   Gap: the later declaration says "add" for an existing file; the schema's bare string is
   "modify" (`schemas/contract.schema.json`, `path` definition), so the later phases are
   mis-declared. PH-05's bundle edit was added to close the handover finding; it is the clearest
   instance.
   Suggested remediation target phase: delivery_planning
   Suggested fix: make the later occurrence a bare path (modify) in each pair.

7. [minor] plan_doc_update_coverage / system_spec_consistency — `goal.docs` (`contract:10-44`),
   `PH-12` paths (`contract:718-737`), `doc/spec/features/feature-monorepo-scaffold-toolchain.md:220`
   Gap: `goal.docs` omits `AGENTS.md` (`PH-12:729`), `.opencode/README.md` (`PH-12:723`) and
   `doc/00-index.md` (`PH-12:722`), all of which PH-12 edits, and it omits
   `doc/spec/features/feature-monorepo-scaffold-toolchain.md`, whose line 220 states "the job set
   itself is unchanged" and is falsified by the new CI job. The broad `doc/spec/features/` path
   lets the coder edit the page, but the explicit list that `plan_doc_update_coverage` reads does
   not name it.
   Suggested remediation target phase: delivery_planning + specification
   Suggested fix: add the four paths to `goal.docs` (the page and the three root/index docs) and
   add the page to `PH-12`'s step text.

8. [minor] test_traceability / cross_artifact_consistency — `AC-41` fault 3 (`contract:131`),
   `PROOF-42` (`contract:316`); `tests/checks/ci-checks.test.ts:705-718`
   Gap: fault 3 removes a new check from the aggregate chain and expects "the CI job battery check
   red". `tests/checks/ci-checks.test.ts:705` pins the exact `package.json` `check` string; after
   the two new checks are added, removing one makes that exact-chain test red as well. The fault
   list names only the battery check, so "exactly its named check red" is not established for
   fault 3. `DEC-30` addresses fault 2 only.
   Suggested remediation target phase: test_planning + delivery_planning
   Suggested fix: name the exact set of checks each fault turns red, or relax the exact-chain pin
   to a derived membership check and state that in the fault list.

### Nit

9. [nit] cross_artifact_consistency — `pm-notes:7` marks `test_planning` complete at
   `2026-12-06T21:48:32.731Z`, while `tests/acceptance/change-surface.acceptance.test.ts` does not
   exist and `pm.md:303` still places the acceptance act in `test_planning`; `DEC-26` moves it to
   admission. The PM can and must perform it at step 6 (`pm.md:368`), so this is not a blocker,
   but the ledger does not record the deferral.
   Suggested remediation target phase: delivery_planning (PM note)
   Suggested fix: add a pm-notes note that the acceptance suite is deferred to the pre-delivery
   admission act under `DEC-26`, naming `pm.md:368` as the mechanism.

10. [nit] cross_artifact_consistency — this review's `lint change` and `preflight` runs appended two
    command-owned `gate.outcome` events (sequence 69, `change.lint.v1`; sequence 70,
    `change.preflight.v1`) to `events.jsonl`. The tree was clean at review start, so iteration-2
    finding 9 is closed; this is the review's own evidence.
    Suggested remediation target phase: delivery_planning (PM commit)
    Suggested fix: land the verdict and the command-owned events through the `commit` primitive.

11. [nit] cross_artifact_consistency — `chg-GH-436-pm-notes.yaml:655` records the iteration-3
    verdict as "1 critical, 3 major, 2 minor, 2 nit", while this file records 1 critical,
    3 major and 4 minor; the note's own text then lists all four minor findings (AC-08, the six
    duplicate `add` paths, the `goal.docs` omissions and AC-41 fault 3). The count, not the
    substance, is wrong; its 2-nit count matches findings 9 and 10, and this record is the third.
    Suggested remediation target phase: delivery_planning (PM note)
    Suggested fix: correct the count to 1 critical, 3 major, 4 minor; do not change the findings.

## Closure table for the ten iteration-2 findings

| # | Iteration-2 finding | Status | Evidence |
|---|---|---|---|
| 1 | critical: acceptance admission mechanism | **Still open (reduced)** | The mechanism is aligned: `AC-36` is admission (`contract:112`), `DEC-26` is a pre-delivery PM act (`contract:254-255`), `PH-01-S01` is deleted (PH-01 steps start at `PH-01-S02`, `contract:388`), and `pm.md:368` delegates to `@acceptance-author` before `@coder`. The proof is weak: `PROOF-36:310`/`TC-36:354` say "oldest commit on the change branch", which the branch's artifact commits contradict, and do not exclude implementation files from the suite commit; `DEC-26`'s "coder's first commit stages the file" contradicts `acceptance-author.md:59`. See Finding 3. |
| 2 | major: `AC-42` inside `PH-13` before the merge | **Still open (partially)** | `AC-42` is out of the `PH-13` criteria (`contract:754`) and `PROOF-43` is manual / `requiredForMerge: false` (`contract:317`). No phase, step, note or closeout entry now covers it; "closeout notes" has no home. See Finding 4. |
| 3 | major: live surfaces and pending changesets undeclared | **Closed** | `dispatch-prompt.ts` and `lint.ts` are in `PH-09` (`contract:632-633`) and named in `PH-09-S05` (`contract:653-655`); `doc/overview/glossary.md` and the three quality test-specs are in `PH-12` (`contract:731-734`) and `goal.docs` (`contract:41-44`); `DEC-20` makes pending changesets live (`contract:242-243`) and PH-12 declares the two plus the new one (`contract:735-737`). |
| 4 | major: handover ordering / `AC-11` serving edit | **Closed** | `PH-01`–`PH-04` declare `handover.required: false` (`contract:405-406,447-449,472-474,510-512`); `PH-05` requires it (`contract:538-540`), declares the bundle edit (`contract:519`) and serves it in `PH-05-S03` (`contract:533-535`); `AC-11` is `PH-05 -> PH-06` (`contract:87`), `PROOF-11:285`, `TC-11:329`. New residual: the duplicate `add` declarations (Finding 6). |
| 5 | major: executor model / step delegation | **Still open (toolsmith half)** | The acceptance half is closed by Finding 1's mechanism; `PH-12` declares `executor: doc-syncer` (`contract:750`) and `PH-11`'s paths are narrowed to seven definition files, the plugin tree and one test (`contract:692-701`). The `@toolsmith` half is prose only: `PH-11` has no `executor`, `coder.md:39`/`run-plan.md:86` run it as the coder, and `pm.md` names no `@toolsmith`. See Finding 2. |
| 6 | minor: broad folders hide phase-family tests and pins | **Closed** | `PH-13-S06` names the five phase-family suites and their paths (`contract:772-776,799-801`); `PH-13-S07` names the six conformance pins and their paths (`contract:777-782,802-804`); `PH-02`–`PH-10` declare exact test files; `PH-11` declares exact files (`contract:692-701`). |
| 7 | minor: `AC-41` fault 2 / CI topology pin | **Still open (worsened)** | `DEC-30` (`contract:262-263`) says the battery test is the sole pin and the job is not in `TS_JOBS`; `tests/fixtures/pins/workflow-topology.json` and four exact-set tests pin the job set, and the pin file and `namespace-gate-binding.test.ts` are undeclared. See Finding 1. |
| 8 | minor: stale pm-notes references | **Closed** | `pm-notes:576-582` corrects the `PH-14`/`PH-01-S04` reference, and `pm-notes:618-639` records the revision-36 remediation. |
| 9 | nit: uncommitted command-owned `events.jsonl` | **Closed at review start** | `git status` was clean at `792db56b9`; the pre-existing sequences 55/56 were committed. This review's lint run appended sequence 69 (Finding 10). |
| 10 | nit: `AC-32` ten-percent target line | **Closed** | `AC-32` (`contract:108`) states the 10 percent target and that it is a reported target and risk signal, never a merge gate; `DEC-17` (`contract:237`) states the same. |

## Judgment calls and evidence

- **The acceptance mechanism is now in the right place; the proof is the residual.** The PM's
  step 6 (`pm.md:368`) and `acceptance-author.md:40,57-59` agree on the order: the acceptance
  author runs and commits the suite before the coder. That closes the critical's process claim. The
  proof's observable is the weak link: it names the branch's "oldest commit", which is not the
  acceptance commit, and it does not assert the suite commit's own file set. The test can be written
  to pass on a coder self-service commit. This is a proof defect, not a mechanism defect.
- **`DEC-30` is the remediation's own break.** The author solved the fault-2 ambiguity by keeping
  the new job out of `TS_JOBS`, but the live job set is pinned in `tests/fixtures/pins/workflow-topology.json`
  and four exact-set assertions. The "sole pin" sentence is factually false, and the pin file is
  undeclared, so `PH-13` cannot stage the fix it needs. This is the highest-value catch of this
  pass.
- **The `@toolsmith` mechanism remains prose-only.** Iteration 2 rejected step-level delegation
  because the executor model admits three roles and the coder's delegation list names neither the
  acceptance author nor the toolsmith. The acceptance half was moved to the PM; the toolsmith half
  was moved into `DEC-18` and a step action. The PM prompt still has no `@toolsmith` instruction,
  and the coder will run `PH-11` because it has no `executor`. The same class of defect survives.
- **`AC-42` is honestly non-gating, but it is unowned.** Removing it from `PH-13` was correct; the
  critic cannot demand a pre-merge step observe a post-merge fact. But the criterion now has no
  phase, note or closeout entry, so `plan_coverage` has one uncovered criterion. A `notes:` entry
  read by the PM is enough.
- **The live surfaces are closed.** Every one of the 15 `doc/spec/features/*` pages that names the
  retired verb is in `goal.docs`; the four guides with the CLI verb (`change-lifecycle`,
  `opencode-agents-and-commands-guide`, `unified-change-convention-tracker-agnostic-specification`,
  `delivery-modes`) are declared; `definition-of-done.md` and `project-inception.md` are English
  false positives. `dispatch-prompt.ts` and `lint.ts` are declared and named. The pending
  changesets are live in `DEC-20` and declared. This finding is genuinely closed.
- **The handover ordering is closed.** The first four phases relax `handover.required`, `PH-05`
  introduces it, the bundle edit is in `PH-05`, and `AC-11` is `PH-05 -> PH-06`. The duplicate
  `add` declarations are a new, minor declaration defect, not a failure of the ordering.
- **The owner gate is unchanged and unsigned.** The open item is revision 5, question ref 1, no
  default. It blocks delivery. Absent it, the findings above still return `NOT_READY`; the PM should
  report the gate and the material findings, not a single condition.

Blocking findings: 1 critical and 3 majors, plus the unanswered owner gate. The change cannot enter
delivery until the CI-topology pins and `DEC-30`/`AC-41` are made consistent, the PH-11 `@toolsmith`
dispatch is modelled, the PROOF-36 observable is tightened, and AC-42 gains a closeout home. Re-run
this gate after revision; this is the third and last pass inside the cap, so a fourth `NOT_READY`
on the same finding is an escalation to the owner.
