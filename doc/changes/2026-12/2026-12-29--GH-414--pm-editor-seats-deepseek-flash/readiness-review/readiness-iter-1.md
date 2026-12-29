# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-414
Date: 2026-12-29
Pause Required: no

Reader: pre-code-reader (readiness-reviewer), round 1. Read at contract revision 4 (bundle `sha256:d47ef0e2fa9e14b2353b16152aab02388d232817bc3c3d947e6215eccd9ade79`, sections goal/facts/criteria/decisions/proofs/work/flags; bundle `missing: ticket — the tracker read was not supplied`, so the ticket was read directly via `gh issue view 414 --repo juliusz-cwiakalski/agentic-delivery-os --json number,title,body,labels,milestone,state,comments`) on branch `chore/GH-414/pm-editor-seats-deepseek-flash`, base `main-tools` at `33b0f939e`, change folder `doc/changes/2026-12/2026-12-29--GH-414--pm-editor-seats-deepseek-flash/`. Shape `flagged`; active flags `protected-path`, `irreversible`; state `pre_code_read`.

## Scope and reproduction

- Ticket read: GH-414 is OPEN, label `change`, milestone `M4: Jaiship-native delivery`; owner decision 2026-11-25 moves `pm` and `editor` from `zai-coding-plan/glm-5.3-flash` to `deepseek/deepseek-flash` with pacing/capability unchanged and no other seat changed; Required behaviour 1-4 require every test, fixture, golden file and document pinning a seat model updated never loosened, counts recomputed, consequences stated, and post-merge override removal plus live resolve read; ACs require committed-policy pm/editor resolve (fixture and post-merge live), 22-seat regression, and no golden/snapshot/documented count disagreement; owner comment places it as B21 after #422 with seat choices owner's.
- Mechanical gates: `jaiship plan validate GH-414` -> `verdict=valid artifact=yaml:chg-GH-414-contract.yaml tier=full readyForDevelopment=true`; `jaiship lint change GH-414` -> `verdict=pass` with warnings only (`change.paths.not-started`, `ci-mirror-missing`, measures); `jaiship brief change GH-414` -> `state pre_code_read revision 4`, flags active `protected-path`/`irreversible`, open items none, OQ-01 post-merge owner-evidence default; `jaiship review finding list GH-414` -> 0 prior findings; `jaiship review rounds allowed GH-414 --reader pre-code-reader --round 1` -> `allowed=yes material_findings=0 large=yes ceiling=3`. Preflight was not re-run (events record pass at head `635a5546c`, 8 checks, typed-block skipped/noted).
- Seat table reproduced in `.jaiship/config.yaml`: delivery lines 133-157 = 24 seats: 10 `zai-coding-plan/glm-5.4`, 12 `deepseek/deepseek-flash`, 2 `zai-coding-plan/glm-5.3-flash` (`editor` line 145 execution/text-only, `pm` line 151 judgment/text-only); 13 judgment / 11 execution; paid lines 166-190 = 24 `deepseek/deepseek-flash` (`editor` 178, `pm` 184). Live `jaiship provider profile resolve --agent pm|editor --for-spawn --json` printed `OC_JAISHIP_AGENT_EDITOR_MODEL` and `OC_JAISHIP_AGENT_PM_MODEL` = `zai-coding-plan/glm-5.3-flash`, 24 entries (12 deepseek, 10 glm-5.4, 2 glm-5.3-flash). Matches VFACT-01/02.
- Base-green tests run with `TMPDIR=$PWD/tmp/tmpdir`: `bun test tests/checks/pm-seat-permissions.test.ts` -> 27 pass / 0 fail (base-green; its GH-481 AC-03 assertion at line 425 will fail after the seat change, see RFIND-01); `bun test tests/checks/ci-checks.test.ts` -> 77 pass / 0 fail, 1139 expects, 70.06s, exit 0 (and `bun test tests/gate/gate-wiring-invariants.test.ts -t "the real composed verify gates command"` -> 1 pass / 0 fail), contradicting VFACT-05's current-date failure claim (RFIND-05).
- Docs/spec and changeset rules reproduced: grep of `doc/spec`, `doc/guides`, `doc/overview`, `doc/tools`, `doc/decisions`, `.opencode` finds no current-truth doc naming a seat model or per-model count (only the frozen historical GH-389 planning example carries `glm-5.3-flash`, and it stays unchanged), so `goal.docs` none is sound; `scripts/checks/changeset/classification.ts` classifies `tests/**` and `.jaiship/config.yaml` release-affecting; `.changeset/config.json` fixed group = core/adapters/cli/mcp/opencode with testkit absent; `tests/checks/privacy-release.test.ts`/`-support.ts` require exactly one added five-package minor changeset with non-empty body and pre-existing byte identity; surfaceMap marks `.jaiship/config.yaml` protected and `.changeset/**` irreversible.
- Affected-test inventory check: repo-wide `glm-5.3-flash` grep finds the eleven files in VFACT-04 plus `tests/checks/ci-checks.test.ts:1172` (synthetic mutation literal, intentionally unchanged) and `.jaiship/config.yaml`; other config readers (`seat-binding-admission.test.ts`, `seat-binding-status-basis.test.ts`, `harness-seat-binding-config.test.ts`, `harness-seat-binding-roster.test.ts`, fixtures `binding-set.ts`, `lanes-seat-bounds.test.ts`, etc.) derive models dynamically from the committed document or use independent fixtures. One omitted affected test was found: `tests/checks/pm-seat-permissions.test.ts` (RFIND-01).
- Not reproduced: the post-merge reference-worker override removal and live resolve read are explicitly post-merge owner evidence outside the repo diff (OQ-01); the contract correctly does not claim them as pre-merge proof. Pre-existing date/thread behaviour of the `ci-checks` mutation battery could not be made to fail on this base in two runs; recorded as RFIND-05 rather than assumed.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL — RFIND-01
- test_traceability: PASS — every AC has proofs; the missing suite is captured under RFIND-01
- cross_artifact_consistency: FAIL — RFIND-01 (plus useful RFIND-02, RFIND-03, RFIND-05)
- decision_capture: PASS — useful RFIND-04
- system_spec_consistency: PASS — useful RFIND-05
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL — RFIND-01
- dod_defined: PASS

The three FAIL facets carry the same single material finding, RFIND-01.

## Findings

1. [material|critical] plan_coverage, plan_code_area_coverage, cross_artifact_consistency — `chg-GH-414-contract.yaml` PH-01 paths (line 103), PH-01-S01/S02 (lines 118, 121), AC-02, PROOF-11; evidence `tests/checks/pm-seat-permissions.test.ts:235-247,390,408-425`; RFIND-01
   Gap: PH-01 paths and steps, the cited suites, AC-02's suite list and PROOF-11 omit `tests/checks/pm-seat-permissions.test.ts`. Its GH-481 AC-03 test at lines 408-425 calls `providerProfiles()` (lines 235-247), which reads the committed `.jaiship/config.yaml` profiles, collects `pm.model` from every profile and asserts `expect(new Set(models).size).toBeGreaterThan(1)` at line 425. At base the set is `{zai-coding-plan/glm-5.3-flash, deepseek/deepseek-flash}` (size 2) and the suite is base-green (`bun test tests/checks/pm-seat-permissions.test.ts` -> 27 pass / 0 fail). Once `delivery.pm` moves to `deepseek/deepseek-flash` (config line 151), both `delivery.pm` and `paid.pm` (line 184, already `deepseek/deepseek-flash`) bind the same model, so the set size becomes 1 and the assertion fails. The ticket requires every test pinning a seat model updated and never loosened and no documented count disagreement; the contract's VFACT-04/DEC-02 inventory claims all 11 edited files are declared and covered, so PH-02's `ts-test`/`ts-aggregate` gates will fail on this missed file and the delivery would stall or ship a red aggregate.
   Suggested remediation target: contract
   Suggested fix: add `tests/checks/pm-seat-permissions.test.ts` to PH-01 paths and a PH-01 step, cite a base-green command for its suite, and specify a non-vacuous replacement assertion proving shell-policy identity while profile seat bindings differ (for example compare a seat that still differs across `delivery` and `paid`, such as a `zai-coding-plan/glm-5.4` seat, or use a fixture profile pair with differing pm models, without deleting or weakening the non-vacuous check); align AC-02, PROOF-11, VFACT-04 and DEC-02 with the 12th affected file.

2. [useful|minor] cross_artifact_consistency — `chg-GH-414-contract.yaml` VFACT-03 observed (line 45); RFIND-02
   Gap: VFACT-03 says "a repository search for glm-5.3-flash outside doc/changes finds only doc/planning/concepts/structured-change-artifacts/examples/small-GH-389". A repo-wide grep at base `33b0f939e` also finds `.jaiship/config.yaml`, the eleven pinned test/fixture files listed in VFACT-04 and `tests/checks/ci-checks.test.ts:1172` (the synthetic mutation literal). The conclusion that no current-truth doc names a seat model or per-model count still holds, and leaving the historical example unchanged is correct.
   Suggested remediation target: contract
   Suggested fix: scope the sentence to docs/current-truth docs (the historical example is the only doc hit; the config and test pins are the intended edit surface), rather than claiming the only repo-wide hit.

3. [useful|minor] cross_artifact_consistency — `chg-GH-414-contract.yaml` PH-01-S01 (line 118) and DEC-02 (line 58); RFIND-03
   Gap: PH-01-S01 and DEC-02 pin the 25/25 role titles to 24/24 and the 50-to-48 seat bodies title, but leave two stale count titles in the already-edited files unpinned: `tests/behaviour/provider-policy-adoption.test.ts:790` still says "25 sorted records" while its body asserts `toHaveLength(24)`, and `tests/structure/provider-policy-adoption-reference.test.ts:1120` still says "with exactly three distinct models" while TC-SEAT-006's assertion moves to two distinct models (`deepseek/deepseek-flash` and `zai-coding-plan/glm-5.4`). Non-material reason: a stale human-readable test title only; it becomes material only if a gate or acceptance check treats test titles as documented counts or asserts title wording against the table.
   Suggested remediation target: contract
   Suggested fix: name both titles explicitly in PH-01-S01/AC-02/PROOF-02 and require them corrected to read 24 records and two distinct models so no test title contradicts the recomputed table.

4. [useful|minor] decision_capture — `chg-GH-414-contract.yaml` DEC-05 (line 64); RFIND-04
   Gap: DEC-05 and its consequence still state "record flags.active empty and leave classification to PM/owner" and "flags.active remains empty in the author pass", while the contract now carries `flags.active: [protected-path, irreversible]` and RSK-03 says PM classifies and the owner signs them; `jaiship brief change GH-414` reports both active flags. Non-material reason: stale author-pass wording; it becomes material if delivery or a gate reads DEC-05 as requiring `flags.active` to be empty and reverts or refuses the confirmed flags.
   Suggested remediation target: contract
   Suggested fix: remove or reword the stale empty-flags clause (keep the classification-boundary history only as past tense) so DEC-05 matches the confirmed flags and RSK-03.

5. [useful|minor] system_spec_consistency — `chg-GH-414-contract.yaml` VFACT-05 observed (line 49); RFIND-05
   Gap: VFACT-05 says `bun test tests/checks/ci-checks.test.ts` "was not cited because its retired-surface mutation battery fails on the current date in tests/gate/gate-wiring-invariants.test.ts (sample intervalEndMs 1798519372121 exceeds expected <= 1795428000714), independent of this change". At base `33b0f939e` on 2026-12-29 the full suite `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/ci-checks.test.ts` exited 0 with 77 pass / 0 fail in 70.06s, and the targeted `tests/gate/gate-wiring-invariants.test.ts -t "the real composed verify gates command"` test passed 1 pass / 0 fail; the deterministic current-date failure was not reproduced. Leaving `ci-checks.test.ts` unchanged and uncited is still defensible because line 1172's literal is a synthetic mutation literal, not a committed seat-model pin.
   Suggested remediation target: contract
   Suggested fix: correct the VFACT-05 observation to record the reproduced base-green result (or record the specific flake evidence if one run failed), and keep the DEC-02 rationale for leaving `ci-checks.test.ts` unchanged as the synthetic-literal reason rather than a date-dependent failure claim.

## Prior findings

None (`jaiship review finding list GH-414` -> findings 0 before this round).

## Routing and next step

Pause Required: no — the owner decision, seat scope and flags are already recorded (ticket GH-414, contract flags active `protected-path`/`irreversible`), and OQ-01's post-merge owner evidence has a recorded default; no `needs_human_input` decision remains. On NOT_READY, PM reopens the `contract` state naming the blocking finding (`jaiship workflow reopen GH-414 contract --reason RFIND-01`); `@contract-author` revises the contract; the change re-enters `pre_code_read`. Round 2 is earned by RFIND-01's material finding and must be requested with `jaiship review rounds allowed GH-414 --reader pre-code-reader --round 2` before it starts.
