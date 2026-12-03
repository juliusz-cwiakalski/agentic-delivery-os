# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-418
Date: 2026-12-03
Pause Required: no

Artifacts reviewed: `chg-GH-418-spec.md` revision 1.2 (23 ACs), `chg-GH-418-test-plan.md` revision 1.2 (42 TCs), `chg-GH-418-plan.yaml` revision 1.1 (7 phases, 199 declared files + 1 folder), `chg-GH-418-pm-notes.yaml` (rulings C1-C3), GitHub issue #418 with the owner comments of 2026-11-29 and 2026-12-02, the delivered tree at `ece89cdad`, and `opencode v2.3.2` on the reference host. No prior readiness record exists; every finding below is new.

Already-ruled items C1, C2, C3 and the five revision-1.2 spec corrections were taken as settled and were not re-litigated. The verdict rests on contradictions found under those rulings.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Counts: 12 findings. critical 3, major 3, minor 5, nit 1.

## What held

- Capture ordering is enforced by content, not only by sequence. Phase 1 re-derives every `tools`, `permission`, `declares`, `mode`, name, and command `description`/`agent`/`subtask` from `git show ece89cdad:<path>`, and `git diff --exit-code ece89cdad -- .opencode .ados-claude` proves nothing moved. A golden or manifest captured late cannot pass unless it equals the base.
- The permission mapping is fully determined for all eight declaration-bearing agents, and it matches the harness's own V1 translation observed on the reference host: one `edit deny` for `image-generator`, one `edit deny` for `external-researcher`, `ceo-assistant` flattened to 69 rules in the declared order, 114 rules in total.
- Native-V2 files keep the `source:` and `claude:` keys: a probe file with both loaded with the declared `mode`, `steps: 150` and an unchanged `system` body, and `request.body` stayed empty.
- A literal sweep of the tree at `ece89cdad` finds 129 tracked files naming a singular root. All are declared by some phase, are one of the 90 move paths, or are the four reported-not-declared planning pages.
- The phase-7 split matches `@doc-syncer`'s safety rule (`.opencode/agent/doc-syncer.md` line 94): `AGENTS.md`, `README.md`, `.opencode/README.md`, `doc/documentation-handbook.md` and `.ai/agent/*.md` are outside its roots and are correctly assigned to delivery. `doc/quality/**` and `doc/00-index.md` are inside.
- The declared transients (phase 2 to 3, phase 3 to 5) are bounded, named, and closed by a later phase that runs the exact suite that was skipped.
- The pin deltas in N1 to N3 match the tree (17-step chain with `prompt-conformance` at index 14; the `steps.length).toBe(17)` literals at `gate-wiring-invariants` 118 and `changeset-precheck-wiring` 327 and 403; the `without` list at `ci-checks` 861-877 has 16 entries).

## Findings

1. [critical] cross_artifact_consistency (also ac_quality, test_traceability): spec §5.1.7 "Declaration oracle" row, AC-10, Appendices C and F; test-plan TC-GH418-017 step 3, TC-GH418-021; plan phase 4 comparator comment and phase 6 arm 1.
   Gap: The tail oracle is false on `opencode v2.3.2`. The resolved `permissions` array is `[base policy][the agent's N declared rules][a harness-fixed pair: browser * deny, skill browser deny]`. A read-only isolated probe on 2026-12-03: a native-V2 agent declaring 3 rules resolved 9 rules, the last two being that pair; all 65 resolved agents in an ambient run end with the same two rules; the live V1 translation of `reviewer` ends `webfetch deny, skill deny, browser deny, skill browser deny`. So `resolved.slice(resolved.length - N)` never equals the declaration for N > 0. The harness also expands `~` in two `ceo-assistant` resources (`~/.config/gh/*`, `~/.kube/*` become absolute home paths), so literal equality fails there as well. AC-10 and phase-6 arm 1 cannot pass as written.
   Suggested remediation target phase: specification, test_planning, delivery_planning
   Suggested fix: Restate the oracle: assert the array ends with exactly the harness pair; compare `resolved.slice(length - 2 - N, length - 2)` with the declaration; compare resources after `~` normalization; assert the isolated base prefix (4 rules) as the isolation check. Carry the same into TC-017/020/021 and the phase 4 and phase 6 texts.

2. [critical] cross_artifact_consistency (also ac_quality): spec §5.1.7 "Mutation proof" row, AC-11, §6 "Failure the change exists to prevent" third line, and the "Roster oracle" row against the "Isolation" row; test-plan TC-GH418-018 step 1 and TC-GH418-019 step 1; plan phase 6 arm 2 and exit criterion 2.
   Gap: The comparator's declared inputs are the resolved JSON and the definition files, and the declaration is the file's own `permissions`. Removing `webfetch deny` from the copied `reviewer.md` removes it from both sides of the comparison, so the fixture exits 0, not 1; AC-11 is unreachable. The same oracle lets the failure the change exists to prevent through: a file that keeps V1 `tools` and gains one V2 key has no `permissions` key, so N = 0, no tail is compared, and §6's third line ("the reference-host fixture fails on the resolved tail") is false.
   Suggested remediation target phase: specification, test_planning, delivery_planning
   Suggested fix: Decide the fixture's declaration source and record it (DEC-11). Recommended: anchor the comparator to the committed golden's `expectedRules`, so the proof is "harness-resolved equals the committed declaration" and a removed rule, a mixed-format file and a truncated block all fail by name, with TC-GH418-005 binding the file to the golden. Otherwise keep it file-anchored, rewrite AC-11 and TC-018 as a harness-dropped or mixed-format mutation, and delete §6's third line.

3. [critical] plan_code_area_coverage (also spec_completeness, test_traceability): spec §5.1.9, F-9, §16.1, AC-13; test-plan TC-GH418-034 step 1 and §7; plan phase 3 scope and the phase 3 and phase 7 grep lines.
   Gap: `scripts/uninstall.sh` (`remove_global_agents` and `remove_global_commands` read `${OPENCODE_GLOBAL_DIR}/agent` and `/command`; header line 11; help line 529) and `scripts/.tests/test-uninstall.sh` (fixture directories at lines 159-160 and 378, discovered by `scripts/run-bash-suites.sh`) consume the installer's destination layout and are named by no artifact. After this change `install.sh --global` writes `agents/` and `commands/` while `uninstall.sh --global` still removes by name from `agent/` and `command/`: an uninstall leaves all 45 product definitions installed, and the suite stays green on its singular fixtures. Every sweep pattern requires `.opencode/agent/`, so it cannot see a global-directory form, and TC-GH418-034's "zero hits" is a false clean. `doc/spec/features/feature-install-lifecycle.md` (lines 261 and 341) describes the uninstaller, so the phase-7 page goes stale as well.
   Suggested remediation target phase: specification, test_planning, delivery_planning
   Suggested fix: Add the uninstaller to F-9 and AC-13: it removes the product's files by name from `agents/` and `commands/` and never a non-product file; decide and record whether it also clears the product's prior singular copies (DEC-12, it touches NG-7). Add a test case per mode, widen the sweep pattern to `opencode/(agent|command)([^a-zA-Z]|$)`, declare both files in phase 3, and add the suite to the phase 3 bash line.

4. [major] spec_completeness (also test_traceability): spec §5.1.7 "Isolation", "Roster oracle" and "Without the harness" rows and Appendix C; plan N8 and phase 6.
   Gap: The fixture's isolation and exit contract is not executable on the reference host as written. (a) The mechanism is unnamed; the harness runs there as a live managed service, and a scratch `HOME` without its own service port exits 1 with "Managed service port ... already in use", which is neither documented reason. The probe needed `HOME`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME` and `XDG_STATE_HOME` on scratch directories, a port written into the scratch configuration, and a project outside every ancestor `.opencode` (an in-repository scratch resolved 63 agents). (b) The scratch server outlives the CLI; two stray servers from the probe were stopped by hand. (c) The seven built-ins (`build`, `compaction`, `explore`, `general`, `plan`, `summary`, `title`) are always in the resolved set and no field marks them (the key union is id, name, model, request, system, description, mode, hidden, permissions, color, steps), so "ambient-only id fails by name" (AC-22) and "ambient-only ids are irrelevant" (Roster oracle) conflict, and the source of "a known ambient-only agent id" is undefined; a reference-host id is private tooling and must not be hardcoded in the public repository. (d) The 0/1/2 exit contract has no arm for an infrastructure failure as distinct from a mismatch.
   Suggested remediation target phase: specification, test_planning, delivery_planning
   Suggested fix: Name the environment and port mechanism and the server stop; define the ambient oracle without a host id (resolved ids are a subset of roster plus built-ins, and the prefix equals the harness base policy); add an infrastructure-failure arm; mirror all of it in TC-017, 018, 019, 022, N8 and phase 6.

5. [major] plan_coverage: plan phase 4 verify lines 1025-1027 and phase 6 exit criterion 4.
   Gap: The runner is verified in phase 4 only by `! grep` and is first executed in phase 6, after phases 2 to 5 have landed; phase 6 forbids editing fixture code. Every runner defect (findings 1, 2 and 4) can therefore surface only there and forces a reopen of the gate, for causes a short run exposes.
   Suggested remediation target phase: delivery_planning
   Suggested fix: In phase 4, run the runner from a scratch root holding a small hand-written V2 sample (the phase 6 mutation arm already works this way) for the acceptance, missing-binary and `--allow-skip` arms, and make the phase 4 exit criterion "the runner's exit contract is observed on the reference host before phase 5".

6. [major] cross_artifact_consistency: plan phase 2 exit criterion 7 against the pm-notes owner-authorization entry ("Merge authority in this delivery stays with the human owner; the PR is left open for review"), spec §18 and RSK-4.
   Gap: The exit criterion requires the CEO-D-171 hand review of the exact `ceo.md` and `ceo-assistant.md` diff to be recorded as a pm-notes entry at phase 2, in an `autonomous` lane where nobody can perform the owner's review. The coder can only stop or record a review that did not happen; the pm-notes place the owner's review at PR time.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Phase 2 records the exact two-file diff (the one-off already proves it is two literals) as the hand-review input; the hand review is the owner's at PR time and is named in the PR body. The trigger stays.

7. [minor] plan_coverage: plan phase 1 golden verify (lines 464-486) and exit criterion 1; test-plan TC-GH418-005.
   Gap: `expectedRules` is checked only for length, eight sentinels and two `ceo-assistant` orderings; its order and effects are not re-derived from the base V1 maps. A wrong order inside `ceo-assistant`'s `read` list or a flipped non-sentinel effect passes phase 1, drives the phase 2 one-off (file against `expectedRules`), and is caught only by the phase 4 recompute. "BOTH captures re-derived" overstates.
   Suggested remediation target phase: delivery_planning, test_planning
   Suggested fix: Derive `expectedRules` in the phase 1 verify with the §5.1.4 mapping and compare element by element; have TC-GH418-005 assert that `expectedRules` equals the recompute so the golden field is gated in CI.

8. [minor] plan_coverage: plan phase 7 verify line 1283 and comment 1279-1281; phase 4 exit criterion 7.
   Gap: `git diff --name-only origin/main-tools...HEAD | grep -vF <change folder>/` exits 0 whenever at least one line prints, which is always the case for a delivery diff, and 1 when the listing is empty, the opposite of "an empty listing is the goal"; the declared-versus-actual audit is a manual reading. The nil-delta proof for `id-prefix-register-binding` (TC-GH418-014 step 5) is not a phase 4 verify line ("by inspection").
   Suggested remediation target phase: delivery_planning
   Suggested fix: Add `pnpm exec jaiship plan diff GH-418 --against origin/main-tools` and require zero `outside-declared` findings; add `git diff --exit-code ece89cdad -- tests/checks/id-prefix-register-binding.test.ts` to phase 4.

9. [minor] ac_quality: spec AC-22, §5.1.7 third bullet, Appendix F "Comparator mutation test" row; test-plan TC-GH418-019 title and expected outcome.
   Gap: "each fail by name" includes the N = 0 arm, which must pass. TC-GH418-019 is titled "seven named failures" but lists five and expects "five named failures plus one clean pass"; with TC-GH418-020 (the pass) and TC-GH418-021 (a sixth failure) the real count is six and one. The oracle's "`false` to deny, `true` to allow" describes V1 booleans, not the V2 `effect` it compares.
   Suggested remediation target phase: specification, test_planning
   Suggested fix: State the comparator arms as six failures plus one passing corner, and use `effect` vocabulary.

10. [minor] spec_completeness: spec §8.5, RSK-1 mitigation, §16.1.1 install-lifecycle row, AC-17; plan phase 7 handover.
    Gap: RSK-1's mitigation "docs name the condition" has no required phrase and no AC. §8.5's "the effect stays deny where a deny is declared" holds today only because both copies are byte-identical at install time (the ambient run shows the two blocks concatenated) and is no guarantee once the stale singular copy diverges. The reference host upgrades from `main-tools` right after the merge, so its live harness double-loads until `~/.config/opencode/agent` and `command` are removed by hand, and no artifact records that post-merge action.
    Suggested remediation target phase: specification, delivery_planning
    Suggested fix: Add "duplicate-directory condition" to the install-lifecycle row and AC-17; state §8.5 as the observed fact; record the reference-host cleanup as a PR-body obligation, together with finding 3's decision.

11. [nit] cross_artifact_consistency: spec §2.1 sweep row against §16.1; plan header transient 2 to 3 and N2.2; AC-16 last clause against TC-GH418-033 step 3.
    Gap: "3 package files / 8 references" against one package file (`packages/cli/src/production.ts`, 4 literals); the phase 2 commit also leaves `.ados-claude/` stale although the 2 to 3 transient names only checks and suites; the `without` pin is at line 417, not 416; AC-16's trailing "an absent/empty root fails rather than passes" reads against the CLI roster's kept empty-source behaviour that §5.1.11 and TC-GH418-033 state.
    Suggested remediation target phase: specification, delivery_planning
    Suggested fix: Align the four statements.

12. [nit] dod_defined: spec §17 and Appendix F.
    Gap: The DoD exists in substance (23 mechanically checkable ACs, NFR thresholds, TC-GH418-040, §16.2) but is not labelled; `dod_check` reads "the change's DoD + AC" from the spec.
    Suggested remediation target phase: specification
    Suggested fix: Add a short "Definition of Done" paragraph naming that union and the #415 exclusion.

## Decision routing

- change (spec decision log and pm-notes): finding 2 (the fixture's declaration source), finding 3 (uninstaller scope and prior-copy handling, which touches NG-7), finding 4 (ambient oracle and built-in exemption), finding 10.
- system or precedent-setting: none. The harness-fixed pair is a verified harness fact and belongs on `feature-agents-and-commands.md`, which is already in the phase 7 list.
- needs_human_input: none.

## Reopen

- specification: findings 1, 2, 3, 4, 9, 10, 11, 12
- test_planning: findings 1, 2, 3, 4, 7, 9
- delivery_planning: findings 1, 2, 3, 4, 5, 6, 7, 8, 10, 11

## Evidence

Read-only checks against the tree at `ece89cdad` and the installed `opencode v2.3.2`; no source file and no artifact was edited.

- Frontmatter of the eight declaration-bearing agents and of all 45 bodies: 114 expected rules (69, 9, 7, 1, 7, 7, 7, 7); only `toolsmith.md`, `bootstrap.md` and `ceo.md` bodies name a singular root or `subtask`, which confirms the three body exceptions.
- Literal sweep `\.opencode/(agent|command)([^a-zA-Z]|$)` over tracked files, excluding `doc/changes`, `doc/decisions` and `.ados-claude`: 129 files; each is declared, a move path, or one of the four reported planning pages. A second sweep without the leading dot found the `uninstall.sh` pair (finding 3).
- `@doc-syncer` write roots (`.opencode/agent/doc-syncer.md` line 94), `ci-topology.ts` (non-recursive `readdirSync` over `scripts/checks`), the 17-step `scripts.check`, the pin line numbers, `yaml` as a root dependency, and `plan diff` semantics (`undeclared-missing` is observational) all match the plan's statements.
- Harness probe, in scratch directories under `/tmp` with `HOME` and the four `XDG_*` variables redirected and a service port written into the scratch configuration: the isolated run resolved 8 agents (7 built-ins and the probe); the native-V2 probe kept `source:` and `claude:`, resolved `mode: subagent`, `steps: 150`, an exact `system` body, an empty `request.body`, and a 9-rule array ending in `browser * deny, skill browser deny`. An ambient run from inside the checkout resolved 65 agents with every agent ending in the same pair and with the tilde resources expanded. All scratch directories and both stray scratch servers were removed; the live service and its configuration are unchanged.
- Disclosure: while removing my scratch output I also deleted `/tmp/gh418-agents.json`, an untracked 861 KB file dated 2026-12-02 23:53 that was not mine. No change artifact references it; it is regenerable with `opencode debug agents`.
