# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-435
Date: 2026-12-03
Pause Required: no

Reviewed afresh, not as a delta: `chg-GH-435-spec.md` v1.4, `chg-GH-435-test-plan.md` v1.3, `chg-GH-435-plan.yaml` v1.2, `chg-GH-435-pm-notes.yaml`, the ticket `juliusz-cwiakalski/agentic-delivery-os#435` (no comments), the prior record `readiness-iter-1.md`, and the tree at HEAD `acf929e8a` (product base `aaf901ca6`). `jaiship plan validate GH-435` reads `verdict=valid`, `readyForDevelopment=true`; `jaiship lint plan GH-435` reads `valid`; `phase list` shows `specification` 18:15:27Z, `test_planning` 18:17:32Z and `delivery_planning` 18:19:23Z, each after its remediated artifact (17:43Z, 17:51Z, 18:12Z). No git operation was performed and no artifact outside this folder was modified.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Counts (open): 0 critical, 7 major, 5 minor, 7 nit (19). Of these, 2 are persistent from iteration 1 (findings 2 and 11) and 17 are new (6 major, 4 minor, 7 nit). Closed from iteration 1: 26 of 28.

## Iteration-1 closure (28 findings)

1. closed — spec F-4, F-5, DM-5, §8.2 `EVT-GATE-OUTCOME`, §8.5, Appendix D, AC-F4-6 and AC-F5-7 now name `gate.outcome` under the `verify` writer with `gateSet`/`headSha`/`gates`, which is `packages/core/src/contracts/capsule.ts` L49, L63 and L79–80; `gate.run` survives only as "where the design pack says …, the delivered name governs"; `capsule.ts` is in no phase's scope; TC-EVT-003, TC-LINT-006 and TC-PREFLIGHT-007 agree. Residual nit: the new parenthetical "the six state-carrying gating appends" (new finding 8).
2. persistent (partially closed) — the tool half is closed: AC-F7-5, DM-10, plan phase 5 and TC-WRITE-006 exist, and the commit scope source is feasible. The half that makes the ticket's first Done-when true is open: `dod_check` is `.opencode/agents/pm.md` step 9 (L415: "for `chg-<workItemRef>-plan.yaml`, every declared plan phase …"), and `coder.md` L29/L85/L119, `run-plan.md` L39/L67, `reviewer.md` L93/L227 and `doc-syncer.md` L32 locate the plan file by name; no AC requires them to read `work.phases`, and phase 11's stated edits of those files cover only the `preflight` phrases and `/write-plan` (new finding 4).
3. closed — `packages/cli/src/edge.ts` is declared in phases 4, 5, 6 and 9; `packages/core/src/index.ts` in phases 2 to 9; both are in inventory (d). Two further registration surfaces remain undeclared (new findings 1 and 2).
4. closed — `tests/structure/vocabulary-conformance.test.ts` L227 pins `commandPages` at 48 over 48 pages and the plan moves it to 49 then 50 with the page named; `scripts/checks/forbidden-literals.registry.json` registers `contract.md` in phase 4 and `preflight.md` in phase 9 (`forbidden-literals.ts` L989–990, `listRepoFiles` L709–713); `doc/00-index.md` L47 reads thirty-five then thirty-six; `tests/structure/cli-edge-seam.test.ts` L614–652 (32 declarers) is LIVE by content and declared in phases 4 and 9.
5. closed — AC-F1-11 matches the design-pack work section: `executor` is an optional phase-level key (`03-schemas.md` L103; `contract.schema.json` `work.phases[].executor`), enum `coder`, `doc-syncer`, `acceptance-author`, `coder` when absent, and neither stored example carries one; TC-CONTRACT-010 and phase 2 own it.
6. closed — F-2 and AC-F2-6 define the channel: `--role`, the enum gains `contract-author` and `acceptance-author`, an undeclared role is `change.schema.invalid`, a declared role without section rights is `change.role.forbidden`; `CHANGE_WRITER_ROLES` (`change.ts` L250) is named in phase 4; TC-CLI-006 steps 1–4 run through the flag; `feature-change-write-transaction.md` is phase 13's.
7. closed — DEC-21; DM-1, F-1, F-9, AC-F1-1 and AC-F9-5 carry the delivered rule (required when the ticket carries one, verbatim, equal to the pm-notes value, `none` only under the exemption); TC-CONTRACT-001 steps 3–4 and TC-INV-005 steps 7–8 assert it; `feature-milestone-governance.md` is declared in phase 13; no PDR-0005 amendment.
8. closed — phase 2 states 19 and 62 distinct `id:` values with the counting rule (L653–659) and its exit criterion (L748); measured on the tree: 19 and 62.
9. closed — DM-4 is "Finding record (T4-owned)", NG-12, F-2, F-4, F-5, AC-F2-6, AC-F5-1, AC-F5-6, AC-F5-7 and Appendix D all say envelope-only with no store; plan trigger L469 guards it. Residual: new finding 10 and nit 14.
10. closed — phase 13 declares `doc/documentation-handbook.md`, `definition-of-ready.md`, `definition-of-done.md`, `ceremony-runner.md`, `m1/commands/plan.md`, the root `README.md` and the three templates; the repository root is a discovery-(b) root; spec §19 states the templates stay as the legacy-shape reference.
11. persistent — step 5 is fixed (commit content only), but the phase citation is wrong again: the test plan says phase 12 (L284, L2588, L2614, L2619, L2623, L3156, L3248) and still "plan phase 10" at L52, while plan v1.2 owns TC-DOCS-002 and `tests/checks/contract-doc-registration.test.ts` in phase 13; plan phase 12 is declaration-only and authors no file (new finding 7).
12. closed — phase 1 L508–511 and exit criterion L592: "stays at its 32 entries (the 33-kind pin … includes `fallback`)"; `DOMAIN_KINDS` holds 32.
13. closed — plan header L85–86, D3 L410 and phase 11 L1825: 22 rows, 21 after; measured 22.
14. closed — `doc/planning/concepts/memory-autonomy-and-visibility.md` is classified as a maintained concept page (L340–343) and declared in phase 13 (L2247).
15. closed — TC-INV-005 runs `git status --porcelain -- .ados-claude/`; §6 (L3060) and §7 (L3147) state the unstaged form and the untouched live index.
16. closed — TC-INV-004 (L2270), §7 (L3146) and RSK-8 (L3197): the final 36-family state is asserted, the 35 state is phase 4's pm-notes boundary evidence.
17. closed — TC-NFR-006 steps 1–5 and TQ-6: the p95 is recorded, never failed, never skipped; phase 9's exit criterion (L1688) agrees.
18. closed — AC-G1-14 is phase 7's (ledger L353, phase 7 comment L1293–1297, exit criterion L1400); phase 1 owns 0 ACs.
19. closed — test plan §8.3 uses `TQ-1..TQ-8` and cites the spec's `OQ-1..OQ-6` as the spec's own series (L3225).
20. closed — spec §17.12 (L551): 77 in-change criteria, AC-G1-2 excluded and closed by the pilot, the measurement row and the retrospective; the checklist (L759) reads AC-G1-1 through AC-G1-14.
21. closed — NG-11 and §7.2 name the uninstaller's name lists; plan D4 and phase 11 L1844–1851 (`ADOS_AGENT_FILES` 24, `ADOS_COMMAND_FILES` 18, `test-uninstall.sh` L531–534).
22. closed — F-11 and AC-F11-1 define the author as the role recorded on the first write, `contract-author`; TC-CARD-001 step 4. Residual: new finding 9 (nothing records that role).
23. closed — phases 1 to 10 each run `bun test tests/structure`; header L175–181 and trigger L474.
24. closed — phase 12 `dependsOn: [10, 11]` with no verdict; phase 13 `dependsOn: [10, 11, 12]`; phase 14 `dependsOn: [13]` holds the review verdict and the battery.
25. closed — AC-F8-2, F-8 and §19 enumerate the marked shapes (the contract and the two examples) and the three unmarked surfaces; TC-SHOW-002 steps 1–4; phase 10.
26. closed — AC-F1-10 asserts the recorded measured counts and identifier preservation only and states no target bound; TC-EXAMPLES-003 step 4.
27. closed — §7 rows for TC-LINT-008 and TC-DOCS-002 read "To Implement".
28. closed — the §17.12 heading and paragraph label AC-G1-3..11 and §3.1 marks them "traceability roll-up; underlying criteria counted once". Nit: AC-G1-13 has the same roll-up form and is unlabelled (new finding 18).

## Findings (open)

1. [major] plan_code_area_coverage — plan phase 5 `scope.files` (L1174–1191) and its comment L1146–1158
   Gap: phase 5 cannot deliver the disclosure it promises with the files it declares. The scope-source enum and the envelope disclosure live in `packages/core/src/contracts/commit.ts` (`COMMIT_SCOPE_SOURCES = ["plan-phase", "plan-union", "plan-absent"]` L152; `CommitEnvelopeData.degradedScope?: "plan-absent"` L401), which no phase declares; the plan names `packages/core/src/contracts/plan.ts` as "the disclosure shape … declared once" home, and that file holds neither. The ceremony tier does not read the plan through `packages/adapters/src/file/plan-artifact.ts` at all: its tier read is `packages/adapters/src/file/ceremony-tier-context.ts` L89–98, which opens `chg-<ref>-plan.yaml` by path with its own parser and falls back to `{ name: "unknown" }` when absent; that file is declared nowhere, so editing `ceremony-tier.ts` (domain) cannot change what the tier is fed.
   Suggested remediation target phase: delivery_planning
   Suggested fix: declare `packages/core/src/contracts/commit.ts` and `packages/adapters/src/file/ceremony-tier-context.ts` in phase 5, correct the "declared once in `contracts/plan.ts`" sentence to the module that holds `COMMIT_SCOPE_SOURCES` and `degradedScope`, and re-derive the phase 5 inventory with the plan's own grep (d) extended to the tier context reader.

2. [major] plan_code_area_coverage — plan phases 2 and 5 (module registration); `tests/fixtures/ports/v1-contract-inventory.json` declared by no phase
   Gap: a third production registration surface is missing. `tests/structure/port-contract-inventory.test.ts` compares every `packages/core/src/contracts/*.ts` module and export two ways against `tests/fixtures/ports/v1-contract-inventory.json` (`compareInventory`: "unexpected contract module", "unexpected export", L85–108). Phase 2 adds the module `packages/core/src/contracts/contract.ts` and phase 5 adds exports to `contracts/plan.ts` or `commit.ts`; both phases run `bun test tests/structure`, so each goes red on its own verify line until the fixture lists them, and the fixture is in no scope. Precedent: GH-434's `d386325b2` edited `contracts/change.ts` and that fixture in one commit. `tests/structure/inventory.json`, which phases 2 to 9 do declare, is the source-file list, a different inventory.
   Suggested remediation target phase: delivery_planning
   Suggested fix: declare `tests/fixtures/ports/v1-contract-inventory.json` in every phase that adds a contracts module or export (2 and 5 at least), and add it to inventory (d).

3. [major] spec_completeness — spec §8.3 DM-10 (L253), §17.7 AC-F7-5 (L491), §16 (L388–399)
   Gap: the bridge's projection is defined only for scope paths. Three of its four named readers consume data a contract does not carry, and the spec says nothing about the mapping. (i) `lint plan` runs `validatePlan` (`plan-validate.ts`), which requires `schemaVersion: delivery.plan.v1`, a declared `tier.name` in `{full, lite}` (`PLAN_KNOWN_TIERS`, `plan.ts` L39), numeric phase ids and a phase `kind` in `{planning, delivery}`; a contract's `work.phases[]` has `PH-nn` ids, no kind and no tier. (ii) The ceremony tier consumes `PlanTierDeclaration` whose `phases` are indices into the eleven lifecycle phases and whose `name` is a known tier (`ceremony-tier.ts` L82–111); `feature-ceremony-runner.md` L192–206 pins "exactly two delivered sources and adds no third vocabulary". (iii) The lifecycle-to-phase mapping is by plan-phase kind (`commit.ts` `LIFECYCLE_PLAN_KINDS` L163–166: `delivery` ↔ `delivery`, `delivery_planning` ↔ `planning`), so which `PH-nn` phases `phase complete delivery` scopes is undecided. Also undefined: whether step-level `paths` (compact rule 2) and `access: read` entries (no `edit`) enter the commit scope. Finally DM-10 names six readers and omits the scheduler family that `feature-plan-schema.md` L273 lists as plan consumers: `resolveQueueWeight` (`queue-weight.ts` L31–33) returns `heavy`/`plan-absent`/`plan.artifact.missing` for an absent plan and `queue-readiness.ts` `tierCondition` (L322–345) falls to `unknown`, so every contract-only change is degraded in the dispatch queue the bridge was added to un-degrade.
   Suggested remediation target phase: specification
   Suggested fix: in DM-10 (with a DEC) state the projection as a full read model: which contract fields or defaults supply the plan tier, each phase's kind and numeric id, whether step paths and `access: read` paths are in the commit scope, and what `lint plan` returns for a contract-only change; name the scheduler readers (queue weight, `tier-known`, `plan validate`, `plan diff`) and either bridge them or declare them out of scope with their consequence in NG.

4. [major] cross_artifact_consistency — spec AC-F7-5 (L491) "dod_check read"; test plan TC-WRITE-006 step 5 (L2038) and §8.2 (L3211); plan phase 5 comment L1153–1154 and phase 11 comment L1790–1802
   Gap: `dod_check` is not a tool projection. No `dod_check` command or function exists under `packages/**` (the identifier occurs only as a phase id in `contracts/pm-notes.ts` and `contracts/commit.ts`); it is `.opencode/agents/pm.md` step 9, which verifies "for `chg-<workItemRef>-plan.yaml`, every declared plan phase" and "all acceptance criteria in `chg-<workItemRef>-spec.md`" (L415–416). The same file-name reads stand in `coder.md` L29, L85 and L119 ("Plan file: `chg-<workItemRef>-plan.yaml`", "Locate plan file"), `run-plan.md` L39 and L67 ("read `phases[]` in `id` order"), `reviewer.md` L93 and L227 ("audit declared `phases[]`") and `doc-syncer.md` L32. TC-WRITE-006 step 5 therefore asserts a prompt act inside an automated CLI case. The spec has no AC for the delivery, review, doc-sync and dod_check prompts reading `work.phases`; phase 11 declares the files but describes the `coder.md`, `run-plan.md` and `pm.md` edits only as `preflight` phrases and `/write-plan`, and leaves `reviewer.md` and `doc-syncer.md` conditional on a criterion about the three-document shape. The ticket's first Done-when stays unproven (iteration-1 finding 2).
   Suggested remediation target phase: specification (the AC), then test_planning and delivery_planning
   Suggested fix: add an AC that for a change with a contract and no plan the `pm.md` dod_check, `coder.md`, `run-plan.md`, `reviewer.md` and `doc-syncer.md` prompts read the contract's `work` phases and criteria, with a prompt-inventory TC in phase 11; make those phase 11 edits required rather than conditional; reword AC-F7-5's `dod_check` clause as that prompt rule and TC-WRITE-006 step 5 to assert only `lint plan` and the ceremony tier.

5. [major] cross_artifact_consistency — plan phase 5 comment L1144–1145 and exit criterion L1220; spec DM-10 (L253), F-10 (L153), DEC-16 (L377); plan phase 6 `dependsOn` (L1255)
   Gap: the plan decides that "a folder holding both keeps the plan". Per decision 40 and `08-migration.md` (L128–133) the earlier files of a change in flight "stay until it lands", so after `state migrate` a change holds a live contract beside frozen earlier files; under the plan's rule its scope source is then the frozen plan, and the contract's `work` paths are never read. F-10 makes every write to an earlier file `change.file.legacy`, so the retained plan is stale by construction. The spec is silent on the both-present precedence, and the only way a folder comes to hold both is the migration, so the rule disables the bridge for exactly the changes that need a revision. Phase 6 also depends on `[4]` only although its converted change is contract-only from its conversion commit onward, and neither the spec nor TC-MIGRATE-003 says whether the conversion removes the earlier files.
   Suggested remediation target phase: specification, then delivery_planning
   Suggested fix: state in DM-10 that once a contract exists it is the scope source and the earlier files are read-only history, or else state that `state migrate` removes them in the conversion commit; make phase 5's precedence follow the spec; add `5` to phase 6's `dependsOn`; add a both-present case to TC-WRITE-006.

6. [major] plan_doc_update_coverage — plan phase 13 `scope.files` (L2199–2252) and comment L2129–2176; spec §16 "Commit primitive | Consumed (no contract change unless the declared trailers need one)" (L398)
   Gap: phase 5 changes the documented contract of the commit primitive and `phase complete`, and the pages that state it are declared by no phase: `doc/spec/features/feature-commit-primitive.md` (L95: "Without a plan artifact the scope source is `plan-absent` and the envelope discloses `degradedScope: "plan-absent"`"), `doc/spec/features/feature-ceremony-runner.md` (L192–206: the tier's two sources; declared only in phase 1, for the error total), and the M1 reference pages `doc/planning/oss-tooling/milestones/m1/commands/commit.md` (L77), `commands/phase.md` (L32) and `man-page.md` (L66). The spec's own component table still calls the commit primitive "Consumed", contradicting DM-10 and AC-F7-5.
   Suggested remediation target phase: delivery_planning (the §16 row: specification)
   Suggested fix: declare the five pages in phase 13 beside `feature-plan-schema.md` and `ceremony-runner.md`; change the §16 row to "Updated (scope source and disclosure)" and add the plan-validation and ceremony-tier domain modules.

7. [minor] cross_artifact_consistency (persistent, iteration-1 finding 11) — test plan L52, L284, L2588–2623, L3156, L3248 against plan phase 13 (L2096–2110, L2250)
   Gap: TC-DOCS-002 is placed in "the phase-12 commit" in seven places and in "plan phase 10" in one; plan v1.2 owns it, with `tests/checks/contract-doc-registration.test.ts`, in phase 13, and phase 12 is the declaration-only handoff that authors no file.
   Suggested remediation target phase: test_planning
   Suggested fix: replace every phase 12 and phase 10 citation for TC-DOCS-002 with phase 13.

8. [minor] system_spec_consistency — spec F-5 (L148) and §8.2 `EVT-GATE-OUTCOME` (L236)
   Gap: "it is not one of the six state-carrying gating appends" names a count that exists in no source: `capsule.ts`, `feature-capsule.md`, `feature-change-write-transaction.md` and the design pack carry no such figure. The delivered distinction is the non-gating `CapsuleProducerPort.append` consumed by `phase`, `commit` and `verify gates` (`feature-capsule.md` L312) against the gating append inside T1's write transaction (`change-write-transaction.ts` L36).
   Suggested remediation target phase: specification
   Suggested fix: cite the delivered distinction instead of the number.

9. [minor] ac_quality — spec F-11 (L154), AC-F11-1 (L526), EVT-CONTRACT-WRITTEN (L234); test plan TC-CARD-001 step 4 (L2545)
   Gap: "whose recorded role on the first write is `contract-author`" and TC-CARD-001's "assert the recorded role" have no recorded home. The delivered `contract.written` payload is closed to `revision`, `sections`, `reason`, `throughCommand` with no optional key (`capsule.ts` L122–125), the role arrives only as the self-declared `--role` flag, and neither `contract ids` nor the header records it, so the role a write ran as is not observable after the fact.
   Suggested remediation target phase: specification
   Suggested fix: name where the role is recorded (for example a `role` field on each `proofs` item, or the pm-notes evidence) without changing the delivered payload key set, or drop the word "recorded".

10. [minor] ac_quality — spec F-4 (L147), F-5 (L148), DM-4 (L247), AC-F3-4 (L448), NFR-12 (L285)
    Gap: the mechanical `RFIND-<nn>` is "allocated against the register and stable for the same miss" with a two-digit number, while NFR-12 claims "0 duplicated or reused identifiers" and lint step 2 checks "minted once". How the number is derived (a hash of the miss, a per-run sequence) and what happens when two distinct misses map to the same two digits are undefined; the lint and preflight write nothing, so "stable" cannot come from a stored counter.
    Suggested remediation target phase: specification
    Suggested fix: state the derivation and the collision rule, and scope NFR-12's zero-duplicate claim to stored identifiers.

11. [minor] cross_artifact_consistency — spec AC-F12-2 (L529) and F-12 (L155); plan phases 4 and 9 (`doc/00-index.md` comment L939–941, L1559) and phase 13 exit criterion L2271; test plan TC-DOCS-002 step 1 (L2610)
    Gap: AC-F12-2 and phase 13's exit criterion say every new page "gains its `doc/00-index.md` row", but phases 4 and 9 add two new pages (`m6/commands/contract.md`, `preflight.md`) that they register and do not index, which matches the delivered convention (`state.md` and `decisions.md` are registered at registry L76–77 and carry no index row; `doc/00-index.md` indexes `doc/spec/features` pages and guides only). "Current-truth page" is undefined, so TC-DOCS-002 step 1 can be read to fail on the two reference pages.
    Suggested remediation target phase: specification, then delivery_planning
    Suggested fix: define the two obligations separately: every new page under `doc/` is registered in the phase that adds it; every new `doc/spec/features` page or guide also gains an index row; align phase 13's exit criterion and TC-DOCS-002 step 1.

12. [nit] cross_artifact_consistency — test plan L57 and L3171 ("DEC-1..DEC-20")
    Gap: the spec carries DEC-21.
    Suggested remediation target phase: test_planning
    Suggested fix: "DEC-1..DEC-21".

13. [nit] cross_artifact_consistency — spec VALIDATION CHECKLIST L764 ("AC-F7-1 through AC-F7-4")
    Gap: AC-F7-5 exists.
    Suggested remediation target phase: specification
    Suggested fix: "AC-F7-1 through AC-F7-5".

14. [nit] cross_artifact_consistency — spec Appendix D row 3 (L669) against AC-F5-3 (L468) and TC-PREFLIGHT-003 step 5 (L1503)
    Gap: a cited command that fails its expectation is "a finding" in Appendix D and "a miss" elsewhere; "finding" now names T4's record, which this change does not write.
    Suggested remediation target phase: specification
    Suggested fix: "a mechanical `RFIND-`, exit 1".

15. [nit] test_traceability — test plan §3.2 `DM-2` row (L160) and §2 (L173)
    Gap: the `DM-2` row omits TC-CONTRACT-010 although the case names DM-2; the Appendix A coverage sentence omits TC-WRITE-006 (and TC-MIGRATE-003 for `state migrate`).
    Suggested remediation target phase: test_planning
    Suggested fix: add the two cases to their rows.

16. [nit] plan_code_area_coverage — plan DECLARATION DISCIPLINE (L123–125) against phases 4, 8, 9, 10 and 11
    Gap: the rule says a `modify` path exists at the base, but seven later-phase entries modify files this change adds (`tests/behaviour/contract-compatibility.test.ts`, `packages/core/src/domain/command-policy.ts`, `contract-write.ts`, `tests/behaviour/contract-events.test.ts`, `packages/cli/src/commands/contract.ts`, `packages/cli/src/output/contract-text.ts`, and the `tests/fixtures/contract/inventory` and `negative` folders).
    Suggested remediation target phase: delivery_planning
    Suggested fix: "a `modify` or `delete` path exists at the base or is an earlier phase's `add`".

17. [nit] cross_artifact_consistency — plan header v1.1 bullet L54–57 against D2 L395–401 and phase 11 L1889–1894
    Gap: the plan still states the milestone as "the contract's optional `milestone`" beside the current "required when the ticket carries one"; only the L36–37 pointer tells a reader which is current.
    Suggested remediation target phase: delivery_planning
    Suggested fix: reword the v1.1 bullet to name DEC-21 without restating the superseded rule.

18. [nit] ac_quality — spec §17.12 heading and paragraph (L532, L551); test plan §3.1 `AC-G1-13` row (L150)
    Gap: AC-G1-13 ("AC-F1-6 through AC-F1-10 pass") has the same roll-up form as AC-G1-3..11 and is not labelled; the test plan marks it plainly "Covered".
    Suggested remediation target phase: specification
    Suggested fix: label AC-G1-13 as a traceability roll-up in both artifacts.

## Ownership arithmetic (verified mechanically)
The spec holds 78 acceptance-criteria rows, 78 distinct (F1 11, F2 7, F3 5, F4 6, F5 8, F6 3, F7 5, F8 3, F9 6, F10 5, F11 2, F12 3, G1 14); the test plan holds 82 case headings, 82 distinct, identical to its index; §3.1 holds 78 rows, one per AC, each naming at least one TC. Every AC and every TC is named by exactly one plan phase's ownership paragraph, none is orphaned, and the per-phase counts match the header ledger line for line: AC 0+13+6+15+1+2+7+3+14+4+7+0+6+0 = 78; TC 1+13+6+18+1+1+7+4+17+4+5+0+5+0 = 82. Plan v1.2 declares 399 entries (381 files, 278 unique; 18 folders, 16 unique; 294 unique in all) with 69 shared, 42 of them by phases 4 and 9 alone, exactly as its header states. Against v1.1 (commit `90e96a7c9`, phases remapped 5–13 → 6–14) v1.2 adds 51 phase-path declarations over 25 distinct paths and removes none; every one of the 25 exists at the base when annotated `modify` and is absent when annotated `add`. Every path named in a verify line exists at base or is a declared add. `TC-PLUGIN-001` and `TC-SYNC-001`, which the plan cites, are GH-434's cases, not gaps.

## Facts re-verified on the tree (base `aaf901ca6`)
True: 19 and 62 distinct `id:` values in the two stored examples (222 and 515 lines); `DOMAIN_KINDS` 32 entries and the 33-kind pin includes `fallback`; nine `change.*` rows; `.opencode/opencode-github-copilot.jsonc` binds 22 agents; 25 agent definitions, 20 command definitions; 48 milestone command pages (`m6` holds `state.md` and `decisions.md`), so `commandPages` moves 48 → 49 → 50 and the pin is `vocabulary-conformance.test.ts` L227; `doc/00-index.md` L47 reads "thirty-four-family" and is a `required` phrase of that page (`doc-conformance.test.ts` L1672–1674); nine bound pages carry a 34-count phrase and all nine are declared in phases 4 and 9; the carrier family is 47 declared paths (56 shared by phases 4 and 9 less the nine composition files, plus five also declared by 13), and the twelve remaining grep hits pin no count or tail; `cli-edge-seam.test.ts` L614–652 holds 32 declarers in an exact list; `state.md` and `decisions.md` are registered at registry L76–77; `forbidden-literals.ts` L989–990 and `listRepoFiles` L709–713 behave as the plan says; `CAPSULE_EVENT_KINDS` closes at thirteen, `verify` is a writer and `gate.outcome` requires `gateSet`, `headSha`, `gates`; `contract.written` requires `revision`, `sections`, `reason`, `throughCommand` with no optional key; `readPlanArtifact` returns plan text or absence, and the scope source is `readPlanContext` and `planPhasesOf` in `edge.ts` L895–933 over it; `pm-notes` phase completions postdate the remediated artifacts.

False or unsupported: "the six state-carrying gating appends" (finding 8); "the disclosure shape is declared once in `packages/core/src/contracts/plan.ts`" (finding 1); "dod_check, whose read is the `phase` family's projection" (finding 4); "a folder holding both keeps the plan" as a consequence-free rule (finding 5); "Commit primitive | Consumed" (finding 6).

## Decision routing
- `change`: the projection's field mapping and defaults (finding 3), the both-present precedence (finding 5), the prompt-side reader rule (finding 4), the `RFIND-` derivation (finding 10) and the registration-versus-index split (finding 11); record each in the spec's DM or DEC rows.
- `system` / precedent-setting: if the ceremony tier is given a third source rather than a synthesized plan tier, `feature-ceremony-runner.md`'s "exactly two delivered sources" pin moves; route that choice to `@decision-advisor`.
- `needs_human_input`: none. D1, D2, D4, the envelope reuse, the milestone rule and the `RFIND-` T2 contract are closed at change scope and need no record under `doc/decisions/**`.

## Next remediation target phases
1. specification: findings 3, 4 (the AC), 5, 8, 9, 10, 11, 13, 14, 18.
2. test_planning: findings 4 (TC-WRITE-006 step 5), 7, 12, 15, and the re-trace of every TC the specification changes touch.
3. delivery_planning: findings 1, 2, 4 (phase 11's required edits), 5 (phase 6 `dependsOn`), 6, 11, 16, 17.
