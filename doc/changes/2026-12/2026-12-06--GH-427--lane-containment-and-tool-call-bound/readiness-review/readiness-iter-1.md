# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-427
Date: 2026-12-06
Pause Required: no

Finding counts: critical 1, major 9, minor 4, nit 1.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

The contract is well disciplined in shape (five criteria, five proofs, four
phases, verified anchors, a valid plan source) and the authored-red acceptance
window is honestly recorded. The failures below are substantive: the change
narrows the ticket's first required behaviour without an owner-accepted
non-goal, two current-truth pages will be left contradicting the delivered
behaviour, the manual proof contradicts its own open question, and the AC-04
property is over-broad relative to the prompts that must remain unchanged.

## Findings

1. [critical] spec_completeness - source ticket (GH-427 body, Required
   behaviour 1 and Acceptance criterion 1) vs contract AC-01, PROOF-01, RSK-02,
   AC-03.
   Gap: The ticket requires that a lane cannot read or search outside its
   declared directories, and its observed incident was a home-directory search.
   The contract contains only the `read`/`edit`/`glob`/`grep` tool class; the
   `shell` (bash) path is left with host authority, and RSK-02 itself concedes
   "a shell search could still escape". AC-03/PROOF-03 then says "attempts a
   search of the home directory" without naming the tool, so the manual check
   can pass on the `grep` tool while the shell class that produced the incident
   remains open. `list` is also not modelled. A shell escape is not a declared
   non-goal (NG-01 is network, NG-02 is generated sandboxes); it is only a risk
   with a deferred "separate product-level decision".
   Suggested remediation target phase: specification
   Suggested fix: Either add a `shell` (and `list`) rule to the committed
   permission block, or add an explicit NG that scopes the shell path out and
   obtain owner acceptance for that scope change (a `needs_human_input`
   decision), and pin AC-03/PROOF-03 to the exact search mechanism it exercises
   (tool `grep`/`glob` versus a shell `find`/`grep`).

2. [major] system_spec_consistency - contract DEC-01, RSK-01, VFACT-03 vs
   `doc/spec/features/feature-state-layer.md` ("State root scope"),
   `doc/spec/features/feature-projects.md` (host-root resolution), and
   `doc/spec/features/feature-dispatch-engine.md` (Bash fallback, line 1414).
   Gap: The committed rule allows only `~/.jaiship-state/*` and
   `~/.jaiship-state/**`, but the current-truth state layer resolves the host
   root as an absolute `<PREFIX>_STATE_DIR` environment override first, then a
   repository-local default, then the prior-identity root. A lane whose product
   state root is any of those other values is denied its own declared state
   directory, which is the opposite of the ticket's "state directory is
   allowed" requirement. DEC-01/RSK-01 say "allow the state root" as if the
   committed static rule follows the resolved root.
   Suggested remediation target phase: specification
   Suggested fix: State the default-root-only limitation explicitly and decide
   its handling (an override-aware mechanism, or an accepted and disclosed
   limitation with the operator remedy), and reconcile DEC-01's consequence
   "the state root is readable" with the override/prior-root cases.

3. [major] cross_artifact_consistency - contract PROOF-03 (`requiredForMerge:
   true`) vs contract OQ-03 default ("it is not a merge gate") and AC-03
   ("a lane running in a worktree at the change branch tip") vs OQ-03 ("a
   scratch worktree ... the lane's live worktree is not the check target").
   Gap: The proof declares the manual reference-host check a merge obligation;
   the open-question default declares it is not a merge gate. The two statements
   cannot both hold, and the criterion's subject ("a lane") differs from the
   open question's subject (a scratch worktree).
   Suggested remediation target phase: test_planning
   Suggested fix: Choose one status for PROOF-03. If it is required for merge,
   remove "not a merge gate" from OQ-03 and make AC-03 name the scratch-worktree
   session precisely; if it is not, set `requiredForMerge: false` and record
   the acceptance substitute (the TC-01 fixture) in the proof.

4. [major] plan_coverage - contract work PH-04 (criteria AC-01..AC-05) and
   PH-04-S01.
   Gap: AC-03 is listed under PH-04's criteria, but PH-04's only step is the
   documentation reconciliation; no step or verify performs the manual
   reference-host check, names who performs it, where the scratch worktree is
   made, or records the observation. The one proof that is both manual and
   `requiredForMerge` has no scheduled work.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Add a PH-04 step (or a dedicated phase) that creates the
   scratch worktree at the change-branch tip, runs the named search attempt,
   captures the refusal text naming the directory, confirms the lane continues,
   and records the observation in pm-notes and on the pull request.

5. [major] plan_doc_update_coverage - contract `goal.docs` and work PH-04 paths
   vs `doc/spec/features/feature-config-layer.md` (lane branch table at line
   290, the key table at lines 388-397, and the dispatch-lane key inventory at
   lines 514-524).
   Gap: The change adds `lane.tool-call-bound` to `LANE_BRANCH` and
   `LANE_DEFAULTS`, but `feature-config-layer.md` is the canonical current-truth
   page enumerating every `lane` key, its default, its validation and its
   consumers. It is absent from `goal.docs` and from the PH-04 paths and steps,
   so the delivered config layer would be undocumented.
   Suggested remediation target phase: specification
   Suggested fix: Add `doc/spec/features/feature-config-layer.md` to
   `goal.docs`, add it to PH-04's paths, and extend PH-04-S01 to add the key
   row and the consumer sentence.

6. [major] plan_doc_update_coverage - contract work PH-04-S01 vs
   `doc/spec/features/feature-harness-adapters.md` ("Classification", line 286).
   Gap: The page documents `timed-out` as "Bounded invocation timed out", and
   VFACT-07 records that "no other timeout input exists". The change adds a
   per-tool-call timeout input that reuses the same outcome, but PH-04-S01 only
   names "the permission block and its boundary" for this page. After
   delivery the classification table would still describe the old, narrower
   meaning, contradicting the delivered behaviour.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Extend PH-04-S01 to reconcile the classification table row
   and the prose around it so `timed-out` states both inputs (a bounded
   invocation and a running tool call over `lane.tool-call-bound`).

7. [major] test_traceability - `tests/checks/harness-lane-containment.test.ts`
   (BASE_POLICY and the top-level-only `readPermissions`) vs contract AC-01,
   PROOF-01, DEC-01 ("the global rule applies to every seat, including
   subagents") and the 9 agent definitions under `.opencode/agents/` that carry
   their own `permissions:` lists.
   Gap: The fixture evaluates the base policy plus the top-level `permissions`
   rules only. It does not model the agent-level rules that the pm-notes say are
   appended after the global rules. Four agents (`readiness-reviewer`,
   `reviewer`, `review-feedback-applier`, `toolsmith`) declare
   `{action: edit, resource: "*", effect: allow}`, which, under the fixture's
   own last-match model, would override the global
   `{action: edit, resource: "~/.jaiship-state/*", effect: deny}` after
   `external_directory` allows the state root. The claimed "edit to the state
   root is denied" is therefore unproven for those seats and may be false.
   Suggested remediation target phase: test_planning
   Suggested fix: Extend TC-01 to evaluate the appended agent rule sets (or a
   representative seat), assert the state-root edit deny for every seat that
   declares `edit`, and add a per-agent external_directory-free assertion (or a
   per-agent deny rule) if the global deny is meant to survive.

8. [major] ac_quality - contract AC-04 and PROOF-04 vs existing prompts (for
   example `.opencode/agents/coder.md` line 27, `doc-syncer.md` line 29,
   `readiness-reviewer.md` line 58, `reviewer.md` lines 90 and 201) and NG-04.
   Gap: AC-04 says "none instructs a filesystem search for state", and PROOF-04
   says "no scanned prompt instructs a filesystem search for a state file".
   Five existing prompt statements instruct a filesystem search
   (`search doc/changes/**/*--<workItemRef>--*/`) to locate the change folder,
   which is the change's state location, and NG-04 forbids rewriting unrelated
   prompt wording. TC-03 therefore cannot enforce the universal claim without
   breaking NG-04, or it must silently ignore the very search class the
   criterion states.
   Suggested remediation target phase: test_planning
   Suggested fix: Narrow AC-04/PROOF-04 to the incident class (a search for
   state outside the change folder's declared discovery path, such as the home
   directory or the state root), and make TC-03 assert the stanza plus the
   absence of that narrower instruction, leaving the change-folder discovery
   rule untouched.

9. [major] plan_coverage - contract work PH-01, PH-02, PH-03 verify lists.
   Gap: PH-01 says TC-01 "closes with this phase", PH-02 adds TC-03, and PH-03
   says TC-02 closes there and adds TC-04, but none of their `verify` lists
   executes a test. Only PH-04's `ts-aggregate` runs the files. A phase can
   therefore be recorded complete (and committed) while the criterion it claims
   is red. The authored-red window explains why `ts-test` cannot run earlier,
   but it does not explain why no per-phase green evidence is required.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Add a per-phase evidence rule (run the phase's acceptance
   test with a named, scriptable gate or record the green split in the phase's
   pm-notes entry, as the red split already is), or add the test execution to
   each closing phase's verify.

10. [major] decision_capture - contract DEC-01/DEC-02/DEC-03, flags
    (`security`, `first-of-a-kind`), OQ-01.
    Gap: The committed global permission block is a durable system-wide
    security boundary: it applies to every seat, every future change and every
    project checkout loaded from this repository, and it cannot be reversed
    without changing committed configuration. That is precedent-setting, not a
    change-local choice, yet it lives only in the contract's decisions while
    OQ-01 defers only network egress and generated per-lane sandboxes. No
    `doc/decisions/**` record is proposed.
    Suggested remediation target phase: specification
    Suggested fix: Propose a decision record (TDR/ADR) for the containment
    boundary and the state-root/edits policy via `@decision-advisor`, or record
    in DEC-01 why the boundary is deliberately change-scoped and reversible
    enough to stay in change docs.

11. [minor] system_spec_consistency - contract VFACT-02.
    Gap: VFACT-02 anchors "V2 orders permission rules by action, resource,
    effect with external_directory as the external boundary" at
    `packages/core/src/contracts/harness.ts#HARNESS_SUPPORTED_VERSION_WINDOW`,
    which contains only the version window (`2.3`, `2.2`). The ordering,
    wildcard, home-expansion and external-before-tool semantics are
    load-bearing for AC-01 and are anchored only in the `containment-mechanism`
    note and external documentation, not in a fact.
    Suggested remediation target phase: specification
    Suggested fix: Re-point the fact at a repository anchor that actually
    carries the permission surface (the installed config schema or a committed
    fixture) or split the version fact from a separately sourced semantics fact.

12. [minor] test_traceability - contract PROOF-04/PROOF-05
    (`expectedOnBase: red`).
    Gap: PROOF-04 and PROOF-05 claim red on the base, but TC-03 and TC-04 do
    not exist on the base (they are added in PH-02/PH-03). Only TC-01 and TC-02
    are authored-red. An absent test is not a red test, so the base claim is
    unverifiable as written.
    Suggested remediation target phase: test_planning
    Suggested fix: Mark the added tests' base expectation honestly (or add
    them authored-red) and keep the red-split evidence only for TC-01/TC-02.

13. [minor] spec_completeness - contract OQ-02 and RSK-04 vs VFACT-02's
    supported window (`2.3` and `2.2`).
    Gap: The bound depends on a persisted running tool part, the contract
    observes only the installed 2.3.2, and OQ-02's default accepts that another
    supported generation may answer nothing, leaving the bound silently absent
    (disclosed but not enforced). The manual reference-host check records only
    the installed generation.
    Suggested remediation target phase: specification
    Suggested fix: State the minimum generation the bound supports, or verify
    the persisted part on every generation in the supported window and disclose
    the result per generation.

14. [minor] ac_quality - contract AC-05.
    Gap: AC-05 says the default "exceeds that duration with the stated
    headroom", but the headroom ("at least a 2x margin") is stated only in
    PROOF-05. The criterion itself does not state the headroom, so AC-05 is not
    self-contained for a reader of the criteria alone.
    Suggested remediation target phase: specification
    Suggested fix: State the headroom requirement in AC-05 (or cite the proof
    predicate by id).

15. [nit] spec_completeness - `chg-GH-427-pm-notes.yaml`, the "Two harness
    findings" note.
    Gap: The note says "Eleven agent definitions declare their own permissions
    lists"; the tree has eight (`ceo-assistant`, `external-researcher`,
    `image-generator`, `pr-manager`, `readiness-reviewer`,
    `review-feedback-applier`, `reviewer`, `toolsmith`). The count is prose
    evidence, not a contract fact, but it weakens the agent-rule argument that
    finding 7 tests.
    Suggested remediation target phase: specification
    Suggested fix: Correct the count in the pm-notes (eight), and let finding 7
    supply the substantive treatment.

Persistent findings: none (first readiness iteration).
