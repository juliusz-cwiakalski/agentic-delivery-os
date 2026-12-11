# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-473
Date: 2026-12-10
Pause Required: no
Reader: pre-code-reader
Contract: revision 3, bundle `sha256:eb8a3f62c2aee810bfa2efbc41659ab8c299deede48e5293b2c915c28fab1a75`
Base: `main-tools` fa59063a7; branch `fix/GH-473/preflight-skipped-check-guard`
Plan source: `yaml:chg-GH-473-contract.yaml` (`plan validate GH-473` = valid, tier full, readyForDevelopment true)
Ticket: GitHub GH-473 in `juliusz-cwiakalski/agentic-delivery-os` (read with `gh issue view 473`; the bundle reported `ticket` missing because the tracker read was not supplied to it).

## Facet Summary
- spec_completeness: PASS — the four ticket acceptance items are covered: skipped is admitted (AC-01), a passing typed block still admits (AC-02), a typed-block miss refuses (AC-03), a non-typed miss refuses (AC-04), the four tests are TC-01..TC-04, and the no-hand-editing/no-invented-typed-block constraint is carried by PH-01-S02 and RSK-03.
- ac_quality: PASS — six criteria, each given/when/then or property, non-overlapping, each testable at the named observable.
- plan_coverage: PASS — PH-01 serves AC-01..AC-04, PH-02 serves AC-05, PH-03 serves AC-06; no criterion is unphased and no phase serves no criterion.
- test_traceability: PASS — PROOF-01..PROOF-06 map one-to-one onto AC-01..AC-06 (PROOF-06 is `manual`, which is right for a doc-statement criterion), and TC-01..TC-05 are named with exact test titles.
- cross_artifact_consistency: FAIL — RFIND-01 (the plan's premise is contradicted by the tree) and RFIND-02 (the plan routes an agent-definition edit to `@coder`, whom the coder prompt forbids it). Ticket → contract → criteria → proofs → work otherwise align; VFACT-03's "requires `pass`" is correct for the base and matches PROOF-01 `expectedOnBase: red`.
- decision_capture: PASS — DEC-01..DEC-05 are accepted in the contract, OQ-01 is open with a stated default, and the shape decision (skipped tolerated rather than an absent typed block recorded `pass`) is recorded. The scope anchor behind AC-05 is raised as RFIND-06 (useful), not as a facet failure, because shipped precedent exists (GH-374, GH-423).
- system_spec_consistency: PASS — `feature-preflight.md` §3.4 already states the absent typed block is skipped and fails nothing (VFACT-06 verified), `feature-workflow-family.md` states the guard as a fact set without a per-fact rule (VFACT-07 verified), and no page under `doc/spec/**` states a skipped check as a failure or a conflicting verdict rule, so AC-06 is an addition, not a correction of a contradiction.
- plan_doc_update_coverage: PASS — `goal.docs` names both spec pages and PH-03 owns them; the lifecycle guide is owned by AC-05 and PH-02 (the split is RFIND-04, useful). The pm-notes doc-risk inventory files (`feature-quality-gates-and-pr.md`, `feature-verify-change-and-exit-taxonomy.md`) were read: neither states the gate verdict set, so no page is left drifted.
- plan_code_area_coverage: PASS — every phase lists its files, including `.ados-claude/**`, the changeset and the new `tests/checks` file. The widened fact's other consumers are inside the same file, and their unproven arms are RFIND-05 (useful), not an unnamed code area.
- dod_defined: PASS — every criterion has a proof with an observable, a predicate and an expected base result; the two doc criteria are reviewable and the rest are testable.

## Findings

1. [material] cross_artifact_consistency — `chg-GH-473-contract.yaml`#work.PH-01, PH-01-S01, PH-01-S02, RSK-03 (RFIND-01)
   Gap: PH-01 declares the guard-fact change and the four behaviour cases as future work, but both already exist in the working tree as a bootstrap that no change document records. The change's own recorded preflight at head `4667f0d79` (revision 3) ran the declared `guard-tests` green, which is only possible with the fix present; RSK-03's own re-run has already advanced the fold to `pre_code_read`. A coder reaching PH-01-S01 finds the edit already made: recording the step claims work it did not do, and not recording it blocks `stepsComplete`.
   Suggested remediation target: contract — add a note recording the bootstrap (why, what, when, by which lane), and state PH-01's status against it, with the preflight run at `4667f0d79` as the evidence.
   Suggested fix: one `notes` entry plus PH-01 wording that the fact and the four cases landed as the bootstrap, whose evidence is the recorded green preflight.

2. [material] cross_artifact_consistency — `chg-GH-473-contract.yaml`#work.PH-02, PH-02-S01 (AC-05) (RFIND-02)
   Gap: PH-02-S01 makes authoring `.opencode/agents/{pm,coder,ceo}.md` a coder-executed step. `.opencode/agents/coder.md` forbids it — "Never author or edit an agent or command definition. A definition change is authored by `@toolsmith` under the PM's dispatch before the phase runs" — and pm-notes states the definitions phase is dispatched to `@toolsmith`. The phase declares no executor (the enum is `coder|doc-syncer|acceptance-author`) and no note records the pre-dispatch, so the plan routes a definition edit to the one role the rule forbids.
   Suggested remediation target: contract — record that the three prompt edits are authored by `@toolsmith` under the PM's dispatch before PH-02, and reword PH-02-S01 to the mechanical application, or rephase the work.
   Suggested fix: one note plus a PH-02-S01 action that names the pre-authored definitions and keeps the coder's part mechanical (the guide, the check and the regeneration).

3. [useful] test_traceability — `chg-GH-473-contract.yaml`#proofs.PROOF-05, DEC-05, work.PH-02-S01 (RFIND-03)
   Gap: TC-05 (`tests/checks/guard-adoption.test.ts`) is cited by no declared verify command, and DEC-05 declines to declare one, so PH-02-S01's guard passes on `prompt-conformance`, which never reads the new file. Confirmation of the check rests on a local run the `adoption-window` note asks the coder to report, and no step evidence carries it.
   Non-material reason: it would be material if the check could not run before merge; `pnpm check` at the gates state executes `tests/checks`, and the admission preflight runs every command cited anywhere in `work`, so a declared command would fail the change's own preflight before the file exists.
   Suggested remediation target: contract — record the local run as PH-02-S01 evidence (a step note or a pm-notes entry), or pin the file with a check that can run after it exists.
   Suggested fix: name the run in the step's evidence and in the DoD reader's note.

4. [useful] plan_doc_update_coverage — `chg-GH-473-contract.yaml`#goal.docs (RFIND-04)
   Gap: `goal.docs` lists only the two `doc/spec/**` pages while the change also rewrites `doc/guides/change-lifecycle.md` (PH-02) and lands a lockstep changeset, so the doc-update inventory is split between `goal.docs` and the work paths.
   Non-material reason: it would be material if the guide update were unowned; AC-05 requires it and PH-02 lists the path, so only the listing is incomplete.
   Suggested remediation target: contract — add the lifecycle guide to `goal.docs`.
   Suggested fix: one line in `goal.docs`.

5. [useful] plan_code_area_coverage — `chg-GH-473-contract.yaml`#facts.VFACT-04, VFACT-05, decisions.DEC-01, OQ-01 (RFIND-05)
   Gap: the changed fact is shared by `lintPasses` (`change.lint.v1`) and `gatesGreen` (`delivery.merge.gates.v1`), but the proofs pin the preflight arm and a `miss` only. A skipped lint entry, an `error`, an unknown verdict, an absent outcome and an empty gate list are argued in DEC-01, RSK-01 and the `shared-gate-fact` note and pinned by no case; OQ-01 asks only about the merge gate set.
   Non-material reason: it would be material if the widened fact could admit a gate that observed a failure or a non-result; DEC-01, VFACT-05 and the merge transaction's pass/fail-only entries rule that out, and the four mandated cases pin the two miss arms.
   Suggested remediation target: contract — add one case, or record in the risk that the boundary rests on analysis.
   Suggested fix: one behaviour case for a skipped non-preflight consumer, or an explicit statement that the boundary is argued and not pinned.

6. [useful] cross_artifact_consistency — `chg-GH-473-contract.yaml`#criteria.AC-05 (RFIND-06)
   Gap: AC-05 expands scope beyond the ticket onto the PM, coder and CEO prompts plus the lifecycle guide, but the contract records no source: the only trace is pm-notes' citation of `CEO-D-221`, which has no record under `doc/decisions/**` and no ticket reference, so a reader of the contract alone cannot verify why the prompt surfaces are in scope.
   Non-material reason: it would be material if the adoption were not established practice; shipped precedent exists (GH-374's prompt-adoption scan, GH-423's guidance check over four surfaces and the guide), so the scope is verifiable from the tree, not only from the external id.
   Suggested remediation target: contract — cite the source of AC-05 in the criterion, the goal or a decision.
   Suggested fix: name the ticket comment or the precedent in AC-05 or DEC-03.

## What passes cleanly

- The chosen shape is right: tolerating `skipped` in the shared fact (DEC-01) rather than recording an absent typed block as `pass`, which would have invented a verdict the preflight never observed.
- The refusal arms are real: a `miss` on `typed-block` and a `miss` on `citations` are both pinned, so the exception cannot widen to a failed check without a red test.
- The base expectations are honest: PROOF-01 and PROOF-05 are `expectedOnBase: red`, PROOF-02/03/04 are green, and the `adoption-window` note names the expected-red set for the coder.
- The generated-plugin and changeset hazards are owned (RSK-02, PH-02-S02), and the merge transaction's independent first-failure read (VFACT-10) means the widening cannot soften a merge.

## Round

Round 1, reader `pre-code-reader`, verdict `fail`. Material findings: RFIND-01, RFIND-02. Both route to the contract author; the change must reopen `contract` and re-enter `pre_code_read`. No pause flag: no decision needs human input, OQ-01 carries a default, and no new precedent-setting decision is required.
