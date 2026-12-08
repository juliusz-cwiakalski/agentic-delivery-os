# Readiness Review Iteration 4

Verdict: NOT_READY
Work Item: GH-436
Date: 2026-12-07
Pause Required: yes (cap / stalemate escalation — see "Why this pauses")

Reviewed artifact set: contract `chg-GH-436-contract.yaml` revision 41 (read directly from the YAML,
not through the bounded renderer), `chg-GH-436-pm-notes.yaml`, `chg-GH-436-open-items.yaml` revision 6,
`events.jsonl` (sequences 1-85), ticket #436 through `gh issue view 436`, follow-up ticket #467, the
owner's route-B directive recorded as **CEO-D-195** (`.ai/local/ceo/session-log.md` checkpoint 254
and `.ai/local/ceo/opensource/prompts/GH-436-resume-narrow-option-b.txt`), the design pack under
`doc/planning/concepts/structured-change-artifacts/`, the live `.opencode` definitions, the live
tests and CI files, `doc/spec/**`, and the tree at `1f86a474b` (clean before this review).

Commands run in this review: `jaiship lint change GH-436` (revision 41, 0 findings, **1 escalation**),
`jaiship plan validate GH-436` (`valid`, `tier=full`, `readyForDevelopment=true`), `jaiship preflight
GH-436` (`verdict=pass`, `checks=7`, `misses=0`, 77 commands, 0 misses). The lint and preflight runs
appended command-owned `gate.outcome` events 84 (`change.lint.v1`) and 85 (`change.preflight.v1`);
`events.jsonl` is therefore dirty and must land with this verdict (see Finding 8).

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Mechanical counts verified against the YAML: 41 criteria, 34 facts, 30 decisions, 4 open questions,
42 obligations, 40 tests, 13 phases, 8 risks, 3 notes, 38 `goal.docs`. Every AC has at least one
obligation, no obligation or test is orphaned, no identifier is duplicated, no declared path begins
with `.github/`, and no declared path is a CI-topology pin file (VFACT-34 holds at the path level).

## Findings

### Critical

1. [critical] plan_code_area_coverage / plan_coverage / cross_artifact_consistency —
   `AC-36` (`chg-GH-436-contract.yaml#criteria`, line 117), `PROOF-36` (line 300), `DEC-26` (line 245),
   `PH-01` paths (lines 354-373); `.opencode/agents/acceptance-author.md:59,64,76`;
   `doc/spec/features/feature-commit-primitive.md:25,93,99`;
   `packages/core/src/domain/commit-staging.ts:63-75`;
   `packages/cli/src/commands/commit.ts:390-412`.
   Gap: the acceptance suite cannot be committed by the role the criterion assigns to commit it.
   `DEC-26` says the suite lives at `tests/acceptance/change-surface.acceptance.test.ts` **and** that
   "no PH-01 path declares the suite". The delivered commit primitive stages untracked files **only**
   inside the declared scope (`feature-commit-primitive.md:25,93`; `computeStagingPlan` classifies
   everything else as `stray`), and a standalone `commit <ref>` on a change that carries a contract
   takes its scope from the union of every declared plan-phase path (`commit.ts:390-412`). No phase
   declares `tests/acceptance/...` or any ancestor of it, so the suite is a stray: the acceptance
   author's `commit` (its own process step 8, which forbids hand-staging) either lands only the
   change folder or refuses `commit.staging-blocked-untracked`. `AC-36` is the `data` flag's
   requiredForMerge admission criterion, so delivery would stop before PH-01. This is a defect the
   iteration-3 remedy introduced: removing the PH-01 declaration to keep the suite out of the coder's
   first commit also removed it from the only staging scope the author's commit reads.
   Suggested remediation target phase: delivery_planning + specification
   Suggested fix: declare `tests/acceptance/change-surface.acceptance.test.ts` (or the folder
   `tests/acceptance/`) in `PH-01`'s `paths`. Declaration grants scope, not authorship: the file is
   already committed and clean when the coder runs, so the coder's implementation commit still cannot
   stage it. Delete `DEC-26`'s "so no PH-01 path declares the suite" sentence and replace it with the
   scope rule it relies on.

### Major

2. [major] cross_artifact_consistency / test_traceability — `PROOF-36` (line 300), `DEC-26`
   (line 245), `AC-36` (line 117), `TC-36` (line 343);
   `doc/spec/features/feature-contract.md:33,219`; `.opencode/agents/pm.md:333`;
   `.opencode/agents/acceptance-author.md:56,59,76`.
   Gap: `PROOF-36`'s predicate is unsatisfiable as written. It requires **one** commit that "is the
   first delivery commit, the oldest commit after the `delivery_planning` completion", whose "file set
   holds `tests/acceptance/change-surface.acceptance.test.ts` **and the contract criteria**". The
   acceptance author writes criteria at process step 5 and the tests at steps 6-8; every
   `contract add` write runs the typed change-folder write transaction and "lands its own commit"
   (`feature-contract.md:33,219`, `pm.md:333`, `acceptance-author.md:76`). So the flow produces
   commit A (contract criteria, change folder only) and commit B (suite only), and A is the oldest
   commit after `delivery_planning`:
   - if the author writes criteria, the first delivery commit is A, and A's file set cannot hold the
     suite (it does not exist yet);
   - if the author writes none, B is first, and B's file set cannot hold the contract criteria.
   The predicate also leaves the durable home of the base-leg run unnamed ("its base-leg run is
   recorded and exits non-zero"): `acceptance-author.md` records it in a session report
   (`output_contract`), which is not durable, and no artifact is named. Separately, if the act does
   add criteria after `delivery_planning` completed, no obligation is added for them and
   `lint change`'s `proof-join` gate would fail at review; the contract must state that the act adds
   no criteria (AC-35/AC-36 already exist) or who adds their proofs.
   Suggested remediation target phase: test_planning + specification
   Suggested fix: name the two commits and their order — "the oldest delivery commit after the
   `delivery_planning` completion is the acceptance author's suite commit (file set: the suite path and
   no `packages/` or `scripts/` path); a contract-criteria commit, if the act adds any, precedes it and
   carries the change folder only" — and name where the red base-leg run is recorded (a pm-notes
   `notes:` entry the PM writes, or the commit's recorded verification). Align `DEC-26`'s
   "PROOF-36 names that commit's file set" sentence.

3. [major] cross_artifact_consistency / plan_coverage — `DEC-18` (lines 228-229), `AC-43` (line 122),
   `PROOF-44` (line 306), `PH-11` (lines 675-702); `.opencode/agents/pm.md:365-372`;
   `.opencode/agents/coder.md:31,39,129-141`; `.opencode/commands/run-plan.md`
   (`directive_parsing`, default "execute all remaining phases" within one invocation).
   Gap: the `@toolsmith` dispatch still has no execution point in the process the PM follows.
   `pm.md` step 6 performs exactly two acts before delivery: it delegates to `@acceptance-author`
   when `security`/`data` is confirmed, then invokes `@coder` via
   `/run-plan <ref> execute all remaining phases no review`. `coder.md:31` says "Execute all phases
   autonomously without pausing for confirmation between phases", and neither `coder.md`'s delegation
   list nor `run-plan.md` names `@toolsmith`. `DEC-18` places the dispatch "at the PH-11 boundary",
   a boundary the prescribed invocation never surfaces to the PM, and it justifies legibility with
   "this contract's own criterion and decision, which the PM reads at every boundary" — but `pm.md`
   reads the contract at `dod_check` (`pm.md:413-414`), not at the delivery handoff. `AC-43`'s
   "committed before the coder's first PH-11 step" is reachable only if the PM segments the run
   (PH-01..PH-10, dispatch, PH-11..PH-13). The owner's route-B directive prescribes exactly that
   segmentation for this lane, so the mechanism is executable **now**; the committed artifacts do not
   say it, so a resumed session or the next lane reproduces the iteration-3 defect. There is also an
   ordering interlock with Finding 2: two admission acts (toolsmith, acceptance author) both land
   commits before PH-01, and `PROOF-36` asserts the acceptance commit is the oldest delivery commit
   without constraining the dispatch order.
   Suggested remediation target phase: delivery_planning + specification
   Suggested fix: add a contract `notes:` entry with `readBy: ["pm"]` (the contract permits at most
   three notes and the third already lists `pm`) that names the segmented execution and the dispatch
   order — toolsmith definitions first, then the acceptance act, then the coder — and align `DEC-18`
   and `AC-43` to "before the coder is invoked" rather than "at the PH-11 boundary". `pm.md`'s own
   line still lands in PH-11 for later changes.

4. [major] cross_artifact_consistency — `chg-GH-436-pm-notes.yaml:736-748` (Route B decision note,
   line 739 "the aggregate chain additions ... move out of this change to ticket #467"),
   `DEC-31` (lines 252-253), `AC-29` (line 110), `PROOF-29` (line 293), `PH-13-S01` (line 770),
   ticket #467 body (Scope).
   Gap: the PM's own record of the authorized scope change says the aggregate-chain additions moved to
   #467, while the contract retains them: `AC-29` requires each new check to be a named member of the
   aggregate chain, `PH-13-S01` wires the two new checks into `package.json`'s `check` ahead of the
   exports-parity tail, and `PH-13` declares `package.json` and the three exact-chain pins. #467's
   scope claims the CI job(s), the pin surface and the `environment-bound` add-ons, and does not claim
   the chain additions. `CEO-D-195` (the owner's directive) also moved only "the CI-job wiring and the
   `environment-bound` add-ons". A PM reading its own ledger at delivery would believe `package.json`
   is out of scope (or would later report a scope violation when the coder wires the chain). `DEC-31`
   itself is correct; the note is not.
   Suggested remediation target phase: delivery_planning (PM ledger correction)
   Suggested fix: add a correcting pm-notes note (the ledger is append-and-correct, never rewritten)
   that the two new invariant checks and their aggregate-chain wiring stay in this change, that #467
   owns only the CI job, its pin surface and the `environment-bound` add-ons, and that `package.json`
   and the three exact-chain pins are in `PH-13`'s scope.

### Minor

5. [minor] cross_artifact_consistency / decision_capture — `PROOF-43` (line 305, `addedBy:
   "environment-bound"`), `AC-42` (line 121), `flags.removed` (line 806), `VFACT-32` (line 186).
   Gap: the narrowed contract removes `environment-bound`, but `PROOF-43` still declares that flag as
   its author and `AC-42` is retained as "the one post-merge observation". The tool's own lint
   reports an escalation for exactly this: "the obligation PROOF-43 was added by environment-bound,
   which the contract does not declare active". `VFACT-34` evidences the removal of the **paths**, but
   nothing records why one of that flag's three add-ons (the post-merge integration check, per
   VFACT-32) survives the flag's removal. The non-gating posture and the `dod_check` home are honest.
   Suggested remediation target phase: specification + test_planning
   Suggested fix: drop `addedBy` from `PROOF-43` (or re-attribute it to `contract`), and state in
   `DEC-31` or `AC-42` that the post-merge observation is retained as a non-gating delivery note
   rather than as a discharged `environment-bound` add-on, so the flag removal and the surviving
   obligation reconcile.

6. [minor] system_spec_consistency / ac_quality — `AC-42` (line 121), `PROOF-43` (line 305),
   `DEC-31` (line 253); `doc/spec/features/feature-pm-notes-lint-and-phase-transitions.md:36`;
   `doc/spec/features/feature-closeout.md` (reads the milestone and the capsule, not notes).
   Gap: `AC-42` says the observation "is recorded as one pm-notes `notes:` entry at `dod_check` and
   **audited at closeout**", and `PROOF-43` repeats "closeout audits that the entry exists". No
   closeout surface reads pm-notes `notes`: the spec states the `notes` collection is free prose,
   opaque and "never inspected", and closeout validates the capsule, candidates, verdicts and the
   milestone. The recording home is now real (pm-notes at `dod_check`); the auditor is not. Since the
   proof is `method: manual` and `requiredForMerge: false`, this is a criterion that cannot be
   verified, not a delivery gate.
   Suggested remediation target phase: specification
   Suggested fix: name the reader — "the PM reads the entry at closeout" — or drop "audited" and say
   the entry is recorded and left for the closeout review; keep the non-gating posture.

7. [minor] cross_artifact_consistency (tracker) — ticket #436 labels (`blocked`, `human-input-needed`)
   against `chg-GH-436-open-items.yaml` revision 6 (`blockers: []`, `questions: []`, `decisions: []`)
   and `events.jsonl` sequence 83 (`change.classified`, environment-bound removed).
   Gap: `DEC-31` records that the CI owner gate is withdrawn and asks no signature, and the typed
   question store is empty, but the ticket still advertises a blocking human input. Any reader who
   checks the ticket before the contract sees a live gate that no longer exists.
   Suggested remediation target phase: delivery_planning (PM tracker act + note)
   Suggested fix: clear the two labels and record the act in a pm-notes `notes:` entry, so the
   tracker agrees with revision 41.

### Nit

8. [nit] cross_artifact_consistency — this gate's `lint change` and `preflight` runs appended
   `gate.outcome` events 84 (`change.lint.v1`, 22:56:22Z) and 85 (`change.preflight.v1`,
   23:03:32Z); `events.jsonl` is the only dirty path in the tree. A second preflight was deduplicated
   by event key.
   Suggested remediation target phase: delivery_planning (PM commit)
   Suggested fix: land this verdict and the two command-owned events in one commit through the
   `commit` primitive.

## Judgment calls and evidence

- **The narrowing is coherent at the path and job level.** No phase declares a `.github/workflows/`
  path or a CI-topology pin; `tests/fixtures/pins/workflow-topology.json` and
  `tests/checks/namespace-gate-binding.test.ts` are declared nowhere and are not needed, because no
  job is added (the iteration-3 critical is genuinely dissolved, not deferred). `VFACT-34` is
  mechanically checkable (it is a fact about `work.phases`), and the removal is recorded twice — the
  `flags.removed` reason and `events.jsonl` sequence 83 — with the exact reference. `NG-08`,
  `DEC-31` and ticket #467 agree on the boundary. The only residue of the removal is Finding 5
  (`PROOF-43`'s `addedBy`) and Finding 4 (the PM ledger's overstatement of what moved).
- **`AC-29`'s narrowing is honest and its retained half is provable.** The statement now claims only
  what this change does: chain membership, and that the executed job is the delivered one. I verified
  the premise: `.github/workflows/ci.yml` `ts-aggregate` runs `pnpm check` (ci.yml:507-511), and
  `scripts/checks/ci-topology.ts:340-355` accepts a `scripts/checks/*.ts` module named in
  `package.json` as "wired", so no workflow line moves and the check still runs on every PR. The
  provable part — chain membership and the three exact-chain pins — is complete: exactly three
  files pin the chain string (`tests/checks/ci-checks.test.ts`, `license-ci-binding.test.ts`,
  `privacy-ci-wiring.test.ts`), and `PH-13-S01` names all three. The honest caveat is precedent, not
  correctness: the two new checks ride the aggregate chain only, while the delivered invariant checks
  of the same era (id-prefix-register, harness-seat-binding, v1-frontmatter, privacy-literals) each
  also have their own `ts-invariants` step. `AC-29` discloses that deviation and assigns the job to
  #467; I would not call it a gap, and I record it so the reviewer does not mistake it for one.
- **Finding 1 is the pass's decisive catch, and it is new.** Iterations 2 and 3 disputed *where* the
  acceptance act runs and *what* the proof observes; both assumed the author could commit the suite.
  The delivered primitive says otherwise: the suite's path is in no declared scope, so it is a
  `stray` under every commit mode (`commit`, `commit --phase delivery`, `phase complete`). I checked
  all 13 phases' declared paths and every folder declaration (`PH-11: .ados-claude/`, `PH-12:
  doc/spec/features/` and `doc/planning/oss-tooling/milestones/m6/commands/`, `PH-13:
  doc/spec/features/`): none covers `tests/`. The remedy is one declaration and one deleted
  sentence, and it does not weaken the reason the declaration was removed (a committed, clean file is
  never re-staged by the coder).
- **Finding 2 is a remediation-by-wording residue, not a wording nit.** `CEO-D-195` itself asked for
  "the first delivery commit with the acceptance author as its committer", and iteration-3's
  suggested fix said "the acceptance suite plus the contract criteria". Both formulations predate
  the observation that `contract add` lands its own commit. The proof as written cannot pass; a test
  author who makes `TC-36` pass must contradict the proof, which is the failure mode the DoR gate
  exists to catch. A fix should name the *suite commit*, not "the first commit".
- **Finding 3 is the iteration-3 major, still not fully closed.** The mechanism is now modeled as a
  criterion, a proof and a check — that is real progress over a prose step — but the trigger is still
  missing from the prompts. The owner's directive supplies the segmentation for this lane, which is
  why I did not rate it critical; the committed artifact set does not, which is why it stays major.
  The cheapest durable fix is a contract note read by the PM (the notes section already admits
  `readBy: ["pm"]`) plus a pm-notes note; both are read before delivery, unlike `pm.md`'s PH-11 edit.
- **AC-42 now has a recording home but not an auditor.** The home (`pm-notes notes:` at
  `dod_check`) is writable and the PM reads its own ledger; the audit claim (Finding 6) is against
  the delivered spec. This is the correct shape for a non-gating observation, minus one sentence.
- **What is genuinely closed from iteration 3.** The CI-topology critical (no job, no pin path, no
  workflow edit); the six duplicate `edit: add` declarations (each later occurrence is now a bare
  modify path); `AC-08`'s reference to the deleted `PH-01-S01` (the criterion now uses
  `PH-01-S02`); the four `goal.docs` gaps (`AGENTS.md`, `.opencode/README.md`, `doc/00-index.md`,
  `feature-monorepo-scaffold-toolchain.md` — all 38 entries resolve, and the scaffold page's "the
  job set itself is unchanged" line at line 220 is true again); the owner gate (withdrawn, open-items
  empty, event 83); and the phase-family / handover / live-surface findings from iteration 2, which
  I re-checked and did not repeat. `PH-11`'s coder steps are mechanical only, `PH-12` keeps
  `executor: doc-syncer`, and every declared path is real or newly added as declared.

## Why this pauses

`CEO-D-195` authorized this pass as fresh content on the narrowed artifact, and the narrowing itself
is sound. The blocking findings are not, however, new *classes*: the acceptance admission mechanism
has now failed three consecutive passes (iteration 2 critical, iteration 3 major, iteration 4
critical), and the `@toolsmith` dispatch has failed two (iteration 3 major, iteration 4 major). Under
the gate's cap that is a stalemate, so the decision to run a fifth remediation belongs to the owner,
not to another automatic loop. The findings are mechanically fixable in one pass on two artifact
phases (`specification`, `test_planning`) plus `delivery_planning`; the recommendation is one bounded
`readiness-iter-5` on the three blocking findings only, or a split of the acceptance admission seam
(the suite's declared scope plus its proof) into its own small change. The trivial-change override is
unavailable: this change adds behavior, touches a contract and the delivery workflow.

Blocking findings: 1 critical and 3 majors. The change cannot enter delivery until the acceptance
suite is inside a declared scope, `PROOF-36` names the commit it actually observes and where the
base-leg run lives, the `@toolsmith` dispatch has a trigger the PM reads before delivery, and the PM
ledger stops claiming the aggregate-chain wiring moved to #467.
