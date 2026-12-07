# Readiness Review Iteration 5

Verdict: NOT_READY
Work Item: GH-436
Date: 2026-12-07
Pause Required: no — the stop-and-split is pre-authorized by CEO-D-196, so no new human question is raised; delivery must not start.

Reviewed artifact set: contract `chg-GH-436-contract.yaml` revision 47 (read directly from the YAML,
not through the bounded renderer), `chg-GH-436-pm-notes.yaml`, `chg-GH-436-open-items.yaml` revision 6,
`events.jsonl` (sequences 1–93), ticket #436 and follow-up #467 through `gh issue view`, the owner's
CEO-D-196 pass-5 directive (`.ai/local/ceo/opensource/prompts/GH-436-resume-pass5-authorized.txt`),
the live `.opencode` definitions, the live commit/preflight/capsule code, `doc/spec/**`, and the tree at
`4cd1575d4` (clean).

Commands run in this review: `jaiship plan validate GH-436` → `verdict=valid`,
`artifact=yaml:chg-GH-436-contract.yaml`, `tier=full`, `readyForDevelopment=true`. I did **not** re-run
`lint change` or `preflight` on purpose: their revision-47 outcomes are already recorded as command-owned
events 92 (`change.lint.v1`, all nine gates pass, head `164ee27ad`) and 93 (`change.preflight.v1`, six
pass, one skipped, head `164ee27ad`), and the contract bytes at HEAD are byte-identical to `164ee27ad`
(`git diff --stat 164ee27ad..HEAD` on the contract is empty), so the recorded outcomes are valid for the
bytes under review and a re-run would only append duplicate event history. I verified the staging
mechanism with a throwaway `computeStagingPlan` invocation under `tmp/` (removed afterwards); the tree is
clean.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Mechanical counts verified against the YAML: 41 criteria, 42 obligations, 40 tests, 13 phases, 8 risks,
3 notes, 38 `goal.docs`, flags active `data`+`contract`, `environment-bound` removed. Every AC has at
least one obligation, no obligation or test is orphaned, no identifier is duplicated, every TC path but
the intentionally-merged `tests/behaviour/contract-plan-read-budget.test.ts` is declared in a phase
(DEC-28), no declared path begins with `.github/`, no phase declares a CI-topology pin (VFACT-34 holds),
and the ticket carries no `blocked`/`human-input-needed` label.

## Findings

### Major

1. [major] cross_artifact_consistency / test_traceability — `PROOF-36` (`chg-GH-436-contract.yaml:300`),
   `TC-36` (`:343`), `PH-01-S02` (`:377`); `.opencode/agents/acceptance-author.md:54,59`;
   `packages/cli/src/commands/preflight.ts:47-87`; `packages/core/src/domain/capsule.ts:277-279`;
   `packages/core/src/domain/commit-staging.ts:58-68`; `packages/cli/src/commands/commit.ts:391-403`.
   Gap: `PROOF-36` observable (a) requires "its file set holds only
   `tests/acceptance/change-surface.acceptance.test.ts`", which is still unsatisfiable. The acceptance
   author runs `preflight` as its mandatory process step 3 (`acceptance-author.md:54`), and that run
   appends a `gate.outcome` event to the tracked `events.jsonl` (`preflight.ts:47-87`; the event key is
   `gateSet + headSha`, `capsule.ts:277-279`, so every new head appends). The commit primitive stages
   **every** tracked pending file regardless of scope, with a scope-drift disclosure
   (`commit-staging.ts:58-61`), and a standalone `commit <ref>` on a contract takes its scope from the
   union of every declared phase path (`commit.ts:391-403`). I simulated the exact staging input: the
   suite (untracked, in scope) and `events.jsonl` (tracked, modified) are both included. So the
   acceptance author's suite commit has a two-file set, not "only the suite". There is no ordering that
   avoids it: committing the PM's own preflight event first changes the head, so the author's
   step-3 preflight appends again. A test author who makes `TC-36` pass must therefore assert something
   weaker than `PROOF-36` states, which is the exact contradiction the DoR gate exists to catch. This is
   the acceptance-admission seam, not a wording nit.
   Suggested remediation target phase: test_planning + delivery_planning
   Suggested fix: reword observable (a) to "the commit adds `tests/acceptance/change-surface.acceptance.test.ts`
   and no path under `packages/` or `scripts/`; the change folder's capsule files (`events.jsonl`) may
   ride along", and align `TC-36` and `PH-01-S02`. Also name the reader of the file set (git, not the
   author's report — `acceptance-author.md:65` reports test paths and the hash, not the full file set).

2. [major] cross_artifact_consistency / system_spec_consistency — `AC-42` (`:121`), `PROOF-43` (`:305`),
   `chg-GH-436-pm-notes.yaml:629-630`; `doc/guides/definition-of-done.md:17,23`;
   `doc/planning/concepts/structured-change-artifacts/12-deterministic-core.md:185`.
   Gap: `AC-42` requires the post-merge observation to be "recorded as one pm-notes `notes:` entry **at
   `dod_check`**", and `PROOF-43`'s observable repeats "recorded at `dod_check`". But `dod_check` is
   phase 10, before `pr_creation` and therefore before the merge the observation reports on
   (`definition-of-done.md:17,23`). The PM's own ledger already says the opposite: "AC-42 moves out of
   PH-13 to a post-merge closeout observation with no delivery step" (`pm-notes:629-630`). So the
   recording home is temporally impossible and contradicts the PM ledger and the lifecycle. The
   non-gating posture is now honest (see finding 4 below), but the home is not: a PM following `AC-42`
   at `dod_check` cannot have observed the merge, and `pm.md:414`'s "verify every criterion is satisfied"
   has nothing to check. This is the same AC-42 seam the owner asked to make honest.
   Suggested remediation target phase: specification
   Suggested fix: name the post-merge closeout as the home (a pm-notes `notes:` entry appended after the
   merge, cited by the pull-request body), drop "at `dod_check`" from `AC-42` and `PROOF-43`, and keep
   `requiredForMerge: false` / "gates nothing at delivery".

### Minor

3. [minor] cross_artifact_consistency — `PH-01-S02` (`:377`) against `PROOF-36` (`:300`) and `TC-36`
   (`:343`).
   Gap: the step still instructs the acceptance-order check to assert the suite "as the **first delivery
   commit**", while the proof now says it must precede the first coder phase commit and the test says
   "precedes the first implementation commit". If the acceptance author writes any criteria through
   `contract add` (its prompt step 5, `acceptance-author.md:56`, which lands its own commit), the suite
   commit is not the first delivery commit, so the step's assertion is false. This is the residue of the
   very "first commit" framing finding 2 of pass 4 removed.
   Suggested remediation target phase: delivery_planning
   Suggested fix: align the step text to "precedes the first coder phase commit, and its added file is
   the suite".

4. [minor] cross_artifact_consistency — `DEC-18` (`:229`), `.opencode/agents/pm.md:368-369`,
   `chg-GH-436-pm-notes.yaml:824-838`.
   Gap: `DEC-18` justifies the dispatch-order note's legibility "by the PM notes", but no pm-notes entry
   names the segmented order or the `@toolsmith` dispatch; the ledger carries only the general CEO-D-196
   lesson ("an act outside the phase run is performed by the PM at a named boundary") and the earlier
   recommendation. `pm.md` step 6 still does not read contract notes before delivery. The committed
   contract note (`:820`) is correct and the pass-5 wrapper supplies the order for this lane, so the
   mechanism exists, but the "and by the PM notes" half of the justification is false for a resumed
   session.
   Suggested remediation target phase: delivery_planning
   Suggested fix: add one pm-notes `notes:` entry naming the order (acceptance author → coder PH-01..PH-10
   → PM `@toolsmith` → `@doc-syncer` PH-12 → coder PH-13), or drop the "and by the PM notes" clause.

5. [minor] spec_completeness / cross_artifact_consistency — `DEC-26` (`:245`),
   `.opencode/agents/acceptance-author.md:46,56`.
   Gap: `DEC-26` states "the admission act adds no criterion", but the acceptance author's process step 5
   is unconditional: "Write the criteria you accept through `contract add`". A literal executor adds a
   criterion, which lands its own commit, has no obligation, and makes `lint change`'s `proof-join` gate
   fail at review (the contract adds no proof for it). The contract's statement is authoritative and the
   author reads it, so this is a risk rather than an impossibility, but the two instructions still
   disagree.
   Suggested remediation target phase: specification
   Suggested fix: state in `DEC-26`/`AC-36` that the acceptance author writes no new criterion because
   AC-35 and AC-36 already carry the data-flag obligations (or name who adds the proofs).

### Nit

6. [nit] ac_quality — `AC-36` (`:117`) "with one case per acceptance criterion".
   Gap: now that `DEC-26` says the act adds no criterion, "acceptance criterion" has no unambiguous
   referent (all 41 ACs, or the two data-flag obligations?). The criterion stays testable in practice,
   but the phrase invites a 41-case suite or an empty one.
   Suggested remediation target phase: test_planning
   Suggested fix: say "one case per data-flag obligation (AC-35, AC-36)".

## What the four authorized fixes actually closed

- **Fix 1 (suite path) — closed at the mechanism level.** `PH-01.paths` now declares
  `tests/acceptance/change-surface.acceptance.test.ts` (`:355`). `packageCovers` treats an exact file as
  covering itself (`packages/core/src/domain/plan-paths.ts:39-43`), the standalone commit scope is the
  union of all declared phase paths (`commit.ts:391-403`), and `computeStagingPlan` stages the untracked
  suite inside that scope (`commit-staging.ts:63-66`). I simulated the input and the suite is included.
  The `DEC-26` sentence that removed the declaration is gone; the replacement rule ("a declared path
  permits staging and does not oblige the phase to write the file", `:245`) is consistent with the final
  lint rule, because the suite is added on the branch and is therefore in the branch diff.
- **Fix 2 (PROOF-36) — structurally improved, still unable to pass.** The single-commit predicate that
  joined the contract-criteria commit and the suite commit is gone; two ordered observables now exist and
  `TC-36` is aligned. But observable (a)'s "only the suite" clause is contradicted by the author's own
  mandatory preflight (finding 1).
- **Fix 3 (PH-11 boundary) — closed as a committed artifact.** The `dispatch-order` note exists with
  `readBy: ["pm"]` (`:820`), `DEC-18` no longer claims a contract read at every boundary (`:229`), and
  `AC-43` says "before the coder is invoked for PH-11" (`:122`). The segmentation is executable with the
  delivered `/run-plan` directives: "execute next 10 phases" runs PH-01..PH-10, then the PM dispatches
  `@toolsmith`, then "execute all remaining phases" resumes at PH-11 (`run-plan.md:55-57,14`). The
  residual is finding 4 (the note is not served by any tool on the base and `pm.md` does not read it).
- **Fix 4 (PROOF-43 / AC-42 auditor) — closed on the two specific defects.** `PROOF-43` carries no
  `addedBy`; the lint at revision 47 passes all nine gates with no escalation (event 92). `DEC-31` states
  the obligation survives the flag removal (`:253`). `AC-42` no longer claims a closeout audit; the
  `dod_check` home is writable and the criterion is explicitly non-gating. The labels are clean
  (`change`, `priority:high`), the open-items store is empty, and the route-B note now records that the
  two new checks keep their aggregate-chain membership (`pm-notes:742-747`), matching `AC-29` and #467's
  scope.

## Judgment calls and evidence

- **The suite path fix is real, not cosmetic.** I checked all 13 phases' declared paths and every folder
  declaration; only `PH-01` covers `tests/`. With the declaration in place, the acceptance author's
  `commit <ref>` stages the suite under both the standalone (plan-union) and any `--phase` scope. This is
  the first pass where the suite is inside a declared scope, and it dissolves the iteration-4 critical.
- **The remaining blocker is the same seam, one mechanism deeper.** Pass 4's decisive catch was the
  staging scope; the owner's fix closed the scope. The new catch is the *tracked* change folder: the
  commit primitive's "tracked pending is always staged" rule means the author's own preflight event
  rides the suite commit. This is not a hypothetical: `preflight` appends on every pass (iteration 4's
  own run appended event 93), and the event key includes the head SHA, so committing the previous event
  cannot suppress the next. I verified the staging result with the shipped `computeStagingPlan`.
- **The `dispatch-order` note is the right carrier but not self-enforcing.** `readBy: ["pm"]` is free
  text, not tool-enforced (`schemas/contract.schema.json:485-492`), and nothing serves contract notes on
  the base (the bundle builder is delivered by this change). For this lane the PM's pass-5 directive
  supplies the order; for a resumed session the committed note is the only durable carrier. That is why
  finding 4 is a minor, not a blocker — but the owner's own fix text asked for a mechanism the PM reads,
  and a one-line pm-notes entry would make it one.
- **AC-42 is honestly non-gating now, not honestly recorded.** The audit claim is gone and
  `requiredForMerge: false` is consistent with "gates nothing at delivery". The recording home is still
  impossible at `dod_check`, and the PM's ledger already says "post-merge closeout" — so the fix should
  have moved the home, not only deleted the auditor.
- **Mechanical hygiene is otherwise clean.** Revision 47's lint event (92) shows parse/schema,
  identifiers, proof-join, paths, commands, secrets, shape, provenance and measures all pass; the
  preflight event (93) shows citations, versions, commands, literals, gates and obligations pass with the
  typed-block check skipped. `plan validate` is valid/full/ready on the contract projection. No duplicate
  `edit: add` declaration survives, AC-40/AC-41/PROOF-41/PROOF-42/TC-40/TC-41/DEC-30 appear only in the
  DEC-31 removal record, all 38 `goal.docs` entries resolve or are the three new pages PH-12 writes, and
  every live definition that names the `phase` family is declared in `PH-11`.

## Why this stops

Under CEO-D-196 this was the single authorized fifth pass. Two blockers remain: `PROOF-36` observable (a)
is still unsatisfiable for the normal admission flow (major 1), and `AC-42`'s recording home is
temporally impossible and contradicts the PM ledger and the DoD lifecycle (major 2). Per the owner's
directive, the lane stops here, no sixth pass runs, and the acceptance-admission seam (the suite's
declared scope plus its proof and the `dispatch-order` carrier) is split into its own ticket so T3's
remaining five parts can be delivered with a plain admission. The trivial-change override is unavailable:
this change adds behavior, touches a contract and the delivery workflow.

Blocking findings: 2 majors. Delivery may not proceed until `PROOF-36` describes a file set the shipped
staging rule can actually produce, and `AC-42` names a home that exists after the merge.
