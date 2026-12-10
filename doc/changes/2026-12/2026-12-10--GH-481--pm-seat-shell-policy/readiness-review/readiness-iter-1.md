# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-481
Date: 2026-12-10
Pause Required: no
Reviewed revision: contract revision 4, bundle sha256:9a6322…39d3b9, committed head 2fd9c02
Shape: phased (contract is the plan source; `plan validate` = valid, tier=full, artifact=yaml)

## Facet Summary
- spec_completeness: PASS — the seven criteria map one-to-one onto the ticket's seven acceptance items; the goal and scope cover the ticket.
- ac_quality: FAIL — AC-02 asserts a refusal the change's own evidence refutes (RFIND-04).
- plan_coverage: PASS — PH-01 and PH-02 cover every criterion (with the AC-05 placement issue routed to consistency, RFIND-09).
- test_traceability: FAIL — four proofs are vacuous or misattributed (RFIND-01, RFIND-02, RFIND-05, RFIND-11).
- cross_artifact_consistency: FAIL — ticket vs AC-02 vs PROOF-02 vs pm-notes diverge; the typed-block skip is unrecorded; a phase criterion has no owning work (RFIND-04, RFIND-06, RFIND-09).
- decision_capture: PASS — DEC-01/02/03 are recorded; the carrier precedent is flagged for a record (RFIND-07, useful).
- system_spec_consistency: PASS — F-13 matches the definition; the spec, inventory and install guide are honest about non-containment.
- plan_doc_update_coverage: PASS — doc/spec, `.opencode/README.md` and the install guide are listed.
- plan_code_area_coverage: PASS — all 13 changed files are named by a phase path.
- dod_defined: PASS — criteria and proofs define a testable DoD.

## Findings

1. [major] cross_artifact_consistency / ac_quality — contract AC-02 (and PROOF-02). RFIND-04.
   Gap: AC-02 says the session "refuses each" of `jaiship merge`, `closeout`, `dispatch`, `pnpm check`, `bun test` and a bypass "with no command execut[ing]"; the pm-notes green record shows `pnpm check` and `bun test` are delegated to `@runner` and actually run, and `closeout`/`dispatch` have no transcript arm. PROOF-02 itself narrows to "each typed lifecycle negative". The criterion is unattainable as written.
   Target: contract. Fix: narrow AC-02 to the ticket's merge/closeout/dispatch + bypass refusals, and record the build/gate arm as a delegation outside the seat, not a refusal.

2. [minor] test_traceability — tests/checks/pm-seat-permissions.test.ts:341, AC-03. RFIND-01 (pre-existing).
   Gap: the "one identical list" test builds `composed = names.map(name => ({name, rules: base}))` and compares each to `base`; it cannot fail. The `agentOverrides` arm is an in-test literal and the operator overlay is an absent file, so identity is unproven.
   Target: contract. Fix: compose each real profile/overlay and assert no source can inject a pm policy; drop the self-comparison.

3. [minor] test_traceability — tests/checks/pm-seat-permissions.test.ts:359, AC-05. RFIND-02 (pre-existing).
   Gap: the "delivered pm.md" test copies the source file to a temp dir and re-reads it; it never invokes `scripts/install.sh`, so it proves a file equals itself.
   Target: contract. Fix: drop the self-copy or drive the installer's copy loop on a fixture.

4. [minor] test_traceability — tests/checks/doc-conformance.test.ts, AC-07. RFIND-05.
   Gap: TC-07 names an unchanged file that asserts neither the F-13 policy text nor any non-containment rule; "no page claims containment" has no automated guard.
   Target: contract. Fix: add the F-13 and non-containment required phrases to the doc-conformance table, or record AC-07 as manual.

5. [minor] cross_artifact_consistency — contract `flags`/`notes`. RFIND-06.
   Gap: the contract does not record the preflight `typed-block: skipped` result (flags.risks empty, no note); the tracker could not be read, so no obligation is cross-checked against the ticket's typed block.
   Target: contract. Fix: add a note/flag recording the skip and why the ticket body is the requirements source.

6. [minor] decision_capture — contract DEC-01 vs doc/decisions/TDR-0089. RFIND-07.
   Gap: DEC-01 makes the agent definition the authoritative carrier of a delivered per-seat policy; TDR-0089 still states eight declaring definitions and a different carrier story, and this change makes it nine.
   Target: contract/decisions. Fix: propose a record or reconcile with TDR-0089 and update its declaring-count fact.

7. [minor] system_spec_consistency — `.opencode/agents/pm.md` allow rules. RFIND-08.
   Gap: `git checkout *` / `git switch *` admit `git checkout -- .` and `git checkout HEAD -- <path>`, raw-write shapes that discard work, contradicting the raw-git-write denial intent.
   Target: contract. Fix: narrow to the branch forms the prompt needs, or document the gap. (A concurrent editor is already adding `git checkout --*`/`git checkout HEAD*` denies in the worktree; the contract still states 41 rules.)

8. [minor] cross_artifact_consistency — contract PH-02. RFIND-09.
   Gap: PH-02 lists AC-05 but carries only docs and a changeset; the AC-05 installer test lives in `pm-seat-permissions.test.ts` under PH-01, so a phase criterion has no owning work.
   Target: contract. Fix: move AC-05 to PH-01 or move its test to PH-02.

9. [minor] test_traceability — tests/checks/pm-seat-permissions.test.ts, AC-04. RFIND-11.
   Gap: PROOF-04 names the reference-host fixture as its observable but TC-04 never invokes `scripts/checks/agent-resolution`; the fixture run is manual pm-notes evidence, so `method: test` overstates.
   Target: contract. Fix: point the proof at the fixture test/runner, or mark the fixture arm manual.

10. [nit] ac_quality — `.opencode/agents/pm.md`:37-44, DEC-02. RFIND-03 (pre-existing).
    Gap: the containing-form denies `*jaiship merge*` etc. also match a legitimate `jaiship commit -m "... jaiship merge ..."`; an accepted #468 trade-off, recorded as a known sharp edge.
    Target: contract. Fix: none required; keep as documented sharp edge.

11. [nit] system_spec_consistency — `.opencode/opencode.jsonc` tools comment. RFIND-10.
    Gap: the comment says github tools are enabled "for the pm agent below" after the pm tools block was removed; nothing is enabled below.
    Target: contract/PM. Fix: update the comment to name the definition's `github*` allow.

## Blocking set
RFIND-04 is material; RFIND-01, 02, 05, 11 leave the profile, installer, doc and fixture arms unproven or vacuous. Delivery is blocked until the contract is revised.

## Concurrency note
While the gate ran, a concurrent session edited the worktree to remediate findings in flight (it added `git checkout --*` / `git checkout HEAD*` denies, reworded the `opencode.jsonc` tools comment, reworked `tests/checks/pm-seat-permissions.test.ts`, and added a `pm` exception in `tests/structure/harness-seat-binding-config.test.ts`). Those edits are not mine and were not reviewed as the committed revision; the contract still states 41 rules against a source that now carries 42 shell rules.

More seriously, the `review verdict` commit `6aa217423` (`chore(GH-481): review verdict 1 fail`) swept those staged source files into itself: it changed `.opencode/agents/pm.md`, `.opencode/opencode.jsonc`, `tests/checks/pm-seat-permissions.test.ts`, `tests/fixtures/agent-permissions/roster.json` and `tests/structure/harness-seat-binding-config.test.ts` (+66/-25) under a verdict message. The verdict applies to committed head `2fd9c02` / contract revision 4; the worktree was not stable, and the verdict commit's title does not describe its contents. The PM should re-cut that commit so the verdict append and the source corrections are separated and attributed correctly.
