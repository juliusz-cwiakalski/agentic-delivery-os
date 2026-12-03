# Readiness Review Iteration 4

Verdict: NOT_READY
Work Item: GH-435
Date: 2026-12-03
Pause Required: no

Reviewed afresh on the tree at HEAD `9b591ea87` (clean working tree), not as a delta: `chg-GH-435-spec.md` v1.7, `chg-GH-435-test-plan.md` v1.5, `chg-GH-435-plan.yaml` v1.4, `chg-GH-435-pm-notes.yaml`, the ticket `juliusz-cwiakalski/agentic-delivery-os#435` (no comments), the prior records `readiness-iter-1..3.md`, the five modules the DM-10 table is verified against, the delivered staging and envelope code, and the current-truth pages the change reconciles. `jaiship plan validate GH-435` reads `verdict=valid`, `readyForDevelopment=true`, `tier=full`; `jaiship lint plan GH-435` reads `valid`; `phase list` shows `clarify_scope`, `specification`, `test_planning` and `delivery_planning` complete. No git operation was performed and no artifact outside this folder was modified.

**Gate-position note.** This is pass 4 — the first of the two extra passes CEO-D-178 authorizes beyond the three-iteration cap (CEO-D-153 precedent). It is not a stalemate: 15 of iteration 3's 17 findings are closed outright, and the two that remain are narrowed to the *staging* and *disclosure* sentences of the same bridge whose field model is now correct. The model is implementable against the delivered validator; what is not implementable is the claim about which files a lifecycle completion stages and where the origin disclosure lives. `Pause Required: no`: the remedy is author-side text, one further pass remains, and no human decision is needed.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts (open): 0 critical, 2 major, 2 minor, 4 nit (8). Both majors are the residual of iteration-3 findings 1 and 2; neither is a new class.

## Iteration-3 closure (17 numbered findings)

1. **persistent (narrowed to clause iv)** — the DM-10 field table now closes the model: `schemaVersion`, `workItemRef`, variant-derived `tier.name`, canonical 1..11 `tier.phases`, `phases[].id`/`title`/`kind`/`leaseClass`/`scope`, pass-through `leases`/`weightClass`/`doneArtifacts`, omitted optional fields, and the four-phase overclaim is replaced by a per-lifecycle mapping (spec L255–276). `weightClass`/`leases` no longer contradict DM-2 (L245), Appendix B row 6 (L671) or §13 (L362). **Clause (iv) is not closed**: the disclosure is still named but not defined against the delivered envelopes, and the seam's provenance return is unstated (finding 1 below).
2. **persistent (narrowed to the staged set)** — the *scope resolution* is now right: `specification`/`test_planning`/`delivery_planning` → the change folder, `delivery` → the `work` paths, which matches `LIFECYCLE_PLAN_KINDS` (`commands/commit.ts` L164–167) and `planPhaseForLifecycle` (L174–205). The *staged set* sentence is wrong: a completion stages the mapped plan-phase scope **union the change folder** (finding 2 below).
3. **closed** — all five prompt surfaces are required (plan L1951–1958; scope `pm.md` L2091, `coder.md` L2095, `reviewer.md` L2096, `doc-syncer.md` L2097, `run-plan.md` L2102), `tests/checks/contract-prompt-surfaces.test.ts` is declared `add` in phase 11 (L2150), run in its verify line (L2180) and required by an exit criterion (L2204); TC-INV-005 steps 9–10 name the five cases.
4. **closed** — phase 4 reads 14 ACs and explicitly disclaims AC-G1-8 (L976–981); phase 5 reads 2 and names AC-F7-5 + AC-G1-8 (L1234–1237); the ledger agrees (L454–456).
5. **closed** — the scheduler and queue are withdrawn in DM-10 (L276), §8.5 (L286), DEC-22 (L407), §16 (L413) and the plan's stop trigger (L579) and phase-5 comment (L1255–1263); no queue or scheduler file is declared and no test asserts them as consumers.
6. **closed** — `feature-scheduling-engine.md` is declared in phase 13 (L2447) with the required content (L2367–2377) and an exit criterion (L2477).
7. **closed** — §16's commit-primitive row reads "Updated (scope source, `degradedScope`, contract origin)" (L423); the projection row names the four tool consumers and the five prompts (L413).
8. **closed** — `dod_check` is in the prompt list only (AC-F7-5 L516; plan L1262–1263); phase 5's tool list is the commit primitive, `phase complete`, `lint plan`/the plan verdicts and the ceremony tier (L1233, L1368).
9. **closed for the field list** — TC-WRITE-006 step 1 asserts every DM-10 field (L2035) and step 6 the exact keys (L2040). The remaining defect is the carrier those keys ride on (findings 1 and 2).
10. **closed** — TC-DOCS-002's title, case, notes and step 6 now split current-truth (phase-13 commit) from M6 (tree invariant across 4, 9, 13) (L2598, L2608, L2622, L2626, L2635), and phase 13's exit criterion splits the obligation (L2473).
11. **closed** — F-5 and §8.2 name the delivered append points `phase` (`phase.transition`), `commit` (`commit.landed`) and `verify gates` (`gate.outcome`), beside the typed transaction's two kinds (L148, L235); these match `contracts/capsule.ts` L47–49, L58–59, L63 and `feature-capsule.md` L132–134.
12. **closed** — `feature-ceremony-runner.md` §3.8 is declared in phase 13 (L2421) with what it must say (L2357–2366) and an exit criterion (L2477).
13. **closed** — the plan's declared-entry totals are exact on this document: 411 entries, 303 unique, 393 file entries (287 unique), 18 folders (16 unique), 71 shared, measured mechanically; the port-inventory fixture is named in the shared list as (2, 3, 5) (L205–234).
14. **closed** — the annotation reads "resolves the contract whenever a contract exists, including beside a leftover plan; `plan-absent` keeps its meaning for a folder holding neither" (L2446).
15. **closed** — phase 4 drops the inventory fixture; phase 3's declaration names its own widened grammar exports (L943), and phases 2 and 5 remain evidenced.
16. **closed** — F-5's exception now names the typed change-folder write's two gating appends (L148).
17. **closed** — phase 13's exit criterion splits registry/index for current truth from registry/help-coverage for M6 pages (L2473).

Iteration 3's five findings it marked persistent from iteration 2 (its numbers 3, 4, 6, 8, 11) are all **closed** on this tree: 3 → all five surfaces required and tested (see closure 3); 4 → AC-G1-8 single-owned (closure 4); 6 → the scheduling page declared (closure 6); 8 → `dod_check` out of the tool list (closure 8); 11 → the delivered append points named (closure 11).

## Findings

1. [major] spec_completeness / system_spec_consistency / plan_coverage / test_traceability — spec §8.3 DM-10 (L276), §8.5 (L286), DEC-22 (L407), AC-F7-5 (L516), §16 (L423); test plan §2 (L32), §3.2 DM-10 row (L168), TC-WRITE-006 step 6 and expected outcome (L2040, L2047); plan phase 5 comment (L1291–1294) and exit criterion (L1368)
   Gap: the field model is now implementable, but the **disclosure has no defined carrier and the provenance channel is unstated**. (i) DM-10 says "the staging envelope carries `scopeSource: "contract-projection"` and `degradedScope: "contract-projection"`". No delivered envelope carries both: `CommitEnvelopeData` carries `degradedScope` only (`contracts/commit.ts` L401, and current truth enumerates the envelope at `feature-commit-primitive.md` L58 with no `scopeSource`); `CommitStagingPlan` carries `scopeSource` but is not an envelope (`contracts/commit.ts` L223); and `phase complete`'s `commit` block carries neither the origin nor `degradedScope` (`contracts/commit.ts` L415–423; `feature-pm-notes-lint-and-phase-transitions.md` L86). (ii) Nothing says how the origin travels from the seam: `readPlanArtifact` returns text/absence/unreadable with no origin (`adapters/src/file/plan-artifact.ts` L24–52), `readPlanContext` returns `{planPresent, phases}` with no origin (`cli/src/edge.ts` L917–933), and `commit.ts` L387–396 and `phase.ts` L399–401 derive `scopeSource` from `planPresent`/`planPhase` only — so both would disclose `plan-phase` or `plan-absent`, never `contract-projection`, without a new signal. (iii) The plan's exit criterion and TC-WRITE-006 step 6 assert that "`lint plan`, the plan verdicts and the ceremony tier read the same projection **with** `scopeSource` and `degradedScope`"; `lint plan`'s verdict and the tier verdict have no such fields at all. As written, the criterion is satisfiable only by adding undisclosed fields to three envelopes/verdicts.
   Suggested remediation target phase: specification, then test_planning and delivery_planning
   Suggested fix: state the carrier per surface exactly — "`CommitStagingPlan.scopeSource` gains `"contract-projection"`; `CommitEnvelopeData.degradedScope` widens to `"plan-absent" | "contract-projection"`; `PhaseCommitData.commit` gains the same optional `degradedScope` so a `phase complete` discloses the contract origin"; name the seam's provenance return (e.g. `PlanArtifactRead` gains an `origin` discriminator, and the artifact path `plan validate` reports for a synthesized plan); and scope the "same projection" sentence for `lint plan`/the tier to *reading*, not to carrying a staging field.

2. [major] ac_quality / system_spec_consistency / test_traceability — AC-F7-5 (L516), DM-10 (L276), §8.5 (L286), DEC-22 (L407); test plan §2 (L32), §3.2 (L118, L168), TC-WRITE-006 step 3 and expected outcome (L2037, L2046); plan phase 5 exit criterion (L1366)
   Gap: "the first three stage **the contract file only** and no work path" and "`delivery` resolves to the contract's `work` paths … a path outside them is refused" contradict the delivered completion. A lifecycle completion's declared scope is the mapped plan-phase scope **union the change folder** (`feature-commit-primitive.md` L25, L51, L95; `phase.ts` L387–401; `tests/behaviour/phase-staging-scope.test.ts` TC-STAGE-001, which asserts a completion stages `[chg-…-pm-notes.yaml, chg-…-spec.md, …]`). So for `specification`/`test_planning`/`delivery_planning` the staged set is every changed change-folder artifact (at minimum the pm-notes transition this very completion writes), not "the contract file only"; and for `delivery` a path outside the `work` paths but inside the change folder is staged, so "a path outside them is refused" holds only outside the change folder. A test written to step 3 fails; a coder who narrows the scope to match the AC drops the transition write from the completion commit and breaks "both land or neither" (`feature-pm-notes-lint-and-phase-transitions.md` L20).
   Suggested remediation target phase: specification, then test_planning and delivery_planning
   Suggested fix: state the delivered rule — "a completion's scope is the mapped plan-phase scope union the change folder; the projection contributes no plan phase for `specification`/`test_planning`/`delivery_planning` and the contract's `work` paths for `delivery`; an untracked path outside both is the delivered scope refusal" — and align AC-F7-5, TC-WRITE-006 steps 3 and 6 and phase 5's exit criterion to it.

3. [minor] cross_artifact_consistency — plan phase 13 requirement for `doc/spec/features/feature-ceremony-runner.md` (L2359–L2360) against its own exit criterion (L2477) and DM-10/§8.5/DEC-22
   Gap: "It must say the tier input is the plan source: a plan document where one exists, and otherwise — whenever a contract exists — the DM-10 projection" makes a leftover plan win beside a contract, which inverts the contract-wins rule ("once a contract exists it wins: the plan artifact is read only when no contract exists"). The same phase's exit criterion states the correct rule ("the ceremony tier reads the projected tier whenever a contract exists"). A doc-syncer following the comment writes the wrong rule into current truth.
   Suggested remediation target phase: delivery_planning
   Suggested fix: "the projection whenever a contract exists; the plan document only when no contract exists."

4. [minor] cross_artifact_consistency — plan provenance (L5–L10), test plan §1 (L57), spec history (L766)
   Gap: three version claims are stale. The plan says it is authored "from `chg-GH-435-spec.md` v1.6 … and `chg-GH-435-test-plan.md` v1.4 as amended against spec v1.6", but the current spec is v1.7 and the current test plan is v1.5 (the test plan was already v1.5 when the plan was last written); the test plan cites "spec v1.6" and only the v1.6 history note; and the spec's own v1.7 row labels that revision a "DoR iteration-4 remediation" before pass 4 existed — v1.7 is an iteration-3 follow-up (§16's consumer row). The substance of all three artifacts is unchanged by these, but the artifact set is no longer reproducible from its stated provenance.
   Suggested remediation target phase: test_planning and delivery_planning (and the spec's history row in specification)
   Suggested fix: re-state the provenance against spec v1.7 and test plan v1.5, add the v1.7 note to the test plan's §1, and relabel the spec's v1.7 history row as the iteration-3 follow-up that corrected §16.

5. [nit] spec_completeness — DM-10 table rows for `tier` (L261) and `phases[].doneArtifacts` (L272)
   Gap: the `tier` row says "object with `name` and optional `phases`" while the next row makes `tier.phases` mandatory for the projection; and the `doneArtifacts` row says "the four typed slots, each a non-empty string" while `parseDoneArtifacts` accepts any subset of the four slots and only requires a present slot to be a non-empty string (`plan-validate.ts` L191–227). A literal reading overstates both.
   Suggested remediation target phase: specification
   Suggested fix: "`tier` — object with `name` and `phases`" and "the declared subset of the four typed slots, each present slot a non-empty string; absent slots stay absent".

6. [nit] cross_artifact_consistency — plan header L210–L234
   Gap: the "47-carrier prompt-required family" does not match its own parts: 42 paths are shared by phases 4 and 9 alone, five more are named as also carried by 13, and `tests/checks/doc-conformance.test.ts` is carried by 1, 4, 9 and 13 — 48, not 47. The measured totals around it (411/303, 393/287, 18/16, 71 shared) are exact.
   Suggested remediation target phase: delivery_planning
   Suggested fix: re-count and read 48, or drop the sub-total and keep the exact 71.

7. [nit] cross_artifact_consistency — lifecycle records against the artifacts they claim
   Gap: `phase list` records `specification` complete at 19:50:39Z, `test_planning` at 19:51:32Z and `delivery_planning` at 19:54:53Z, but the current spec/test-plan/plan revisions were committed at 20:51:08+01:00 (`24e9ba7f2`). The recorded completions no longer cover the artifact revisions the definition of done will cite.
   Suggested remediation target phase: specification / test_planning / delivery_planning (reopen and re-complete each over the current artifact), with the pm-notes recording it
   Suggested fix: re-complete the three authoring phases after the final revision, or record in pm-notes why the post-completion revisions are covered.

8. [nit] spec_completeness — DM-10 row `phases[].scope` (L269)
   Gap: the row says "the work paths, classified by shape", but it does not say whether that is the phase-level `work.phases[].paths` or the effective set AC-F1-7 defines once a step overrides the phase's paths. A phase whose paths live only on its steps would project an empty `scope`, which `validatePlan` refuses (`plan.schema.invalid`, `plan-validate.ts` L162–189).
   Suggested remediation target phase: specification
   Suggested fix: "the phase's work paths, or — when a phase declares none — the union of its steps' paths (the effective set of AC-F1-7), classified by shape".

## The DM-10 table against the five modules (the crux)

Every row of the table is checked against the delivered code. **The table is correct except for the two sentences outside it (findings 1 and 2).**

| Row | Verdict | Evidence |
|---|---|---|
| `schemaVersion` = `delivery.plan.v1` | correct | required and version-checked (`plan-validate.ts` L371–383; `PLAN_SUPPORTED_SCHEMA_VERSIONS`) |
| `workItemRef` optional string | correct | `plan-validate.ts` L387–389 |
| `tier` required object | correct | `plan-validate.ts` L391–395 |
| `tier.name` = pm-notes variant, absent/invalid `full` | correct, and raises no `tier-mismatch` | `ceremony-tier.ts` L86–96 reports `tier-mismatch` only when the declared name differs from the recorded variant, so a variant-derived name is equal by construction; `ceremony-tier-context.ts` L73–83 resolves an absent/invalid variant to `full` |
| `tier.phases` = canonical 1..11 indices, never `PH-` ordinals; outside 1..11 → `unresolved-phase`; empty resolved set falls back | correct | `PlanTierDeclaration.phases` is `readonly number[]` (`contracts/plan.ts` L240–244); `canonicalSubset` indexes `CANONICAL_PHASE_IDS[phaseId − 1]` and pushes `unresolved-phase` outside it (`ceremony-tier.ts` L62–80); `resolved.size === 0 → undefined → the variant's set` (L78, L102–109); `CANONICAL_PHASE_IDS` holds exactly eleven ids (`contracts/pm-notes.ts` L22–34) |
| `phases` non-empty, ≤ 64 | correct | `plan-validate.ts` L504–515; `PLAN_MAX_PHASES = 64` |
| `phases[].id` positive integer | correct | `plan-validate.ts` L290–297 (an absent id defaults to the position *and* errors) |
| `phases[].title` non-empty | correct | `plan-validate.ts` L300–303; `planPhasesOf` drops a phase without it (`edge.ts` L895–916) |
| `phases[].kind` = `delivery` | correct | `plan-validate.ts` L312–320; `PLAN_PHASE_KINDS` = `planning`, `delivery` |
| `phases[].leaseClass` = `lease-taking` | correct | `leaseClassForPhaseKind("delivery")` = `lease-taking` (`contracts/plan.ts` L379–380); a mismatch is refused (`plan-validate.ts` L333–343) |
| `phases[].scope` ≥1 non-empty key, files/folders/packages by shape | correct | `plan-validate.ts` L162–189; `PLAN_SCOPE_KEYS`; folder = boundary-aware prefix, packages = package-granularity globs (`plan-paths.ts` L3–31) — shape question in finding 8 |
| `phases[].leases` pass-through, ≤16, absent `[]` | correct | `plan-validate.ts` L345–352, L365; `PLAN_MAX_LEASE_NAMES = 16` |
| `phases[].weightClass` pass-through, absent omitted | correct | `plan-validate.ts` L353–359, L366; the `standard` default lives in the queue weight resolver (`domain/queue-weight.ts` L38), which is not a consumer here |
| `phases[].doneArtifacts` pass-through | correct, over-stated by the table | any subset of the four slots (`plan-validate.ts` L191–227; finding 5) |
| omitted optional fields | correct | `summary`/`interactions`/`defaultLeases`/`defaultWeightClass`/`members`/`escalationTriggers` are all optional |

**Per-lifecycle mapping against `phase complete`.** The *scope resolution* matches: `phase complete` reads `readPlanPhase` (`phase.ts` L387), which composes `planPhaseForLifecycle` (`edge.ts` L1099–1104), and `LIFECYCLE_PLAN_KINDS` maps only `delivery → delivery` and `delivery_planning → planning` (`commit.ts` L164–167) — a projected plan emits only `delivery`, so `delivery_planning` matches nothing and `specification`/`test_planning` are not in the table at all; all three fall to `planPhase === undefined`. The *staged set* does not match the AC: `scopePaths` is always `[...planPhase?.declaredScopePaths, changeFolder]` (`phase.ts` L388–391), and staging is the union (finding 2).

**`degradedScope` typing.** Today `CommitEnvelopeData.degradedScope?: "plan-absent"` (`contracts/commit.ts` L401) and `COMMIT_SCOPE_SOURCES = ["plan-phase", "plan-union", "plan-absent"]` (L152). Widening both to include `"contract-projection"` is the right shape — but it reaches only the `commit` primitive's envelope: `phase complete` builds `PhaseCommitData.commit` without either field (`contracts/commit.ts` L415–423; `phase.ts` L639–647). Finding 1.

## Ownership arithmetic (verified mechanically)

- The spec holds **78** acceptance-criteria rows, 78 distinct; the test plan holds **82** case headings, 82 distinct, identical to its §5.1 index (82 rows); §3.1 holds 78 rows, one per AC, and the AC set equals the spec's exactly.
- The plan's ledger lists all 78 ACs and all 82 TCs, with no AC or TC named by no phase and none unknown to the spec/test plan (checked by expanding every `X..YYY` range in the ledger and diffing both ways).
- The ledger arithmetic is right: AC `0+13+6+14+2+2+7+3+14+4+7+0+6+0 = 78`; TC `1+13+6+18+1+1+7+4+17+4+5+0+5+0 = 82`. Every family count matches its rows, and phase 4 = 14 / phase 5 = 2 now agrees with both paragraphs.
- The plan's declared-entry counts are exact: **411** entries, **303** unique, **393** file entries (287 unique), **18** folders (16 unique), **71** shared paths — re-measured on this document.

## Facts re-verified on the tree

True: `plan validate` valid / `readyForDevelopment`; `lint plan` valid; the four artifact phases complete; the DM-10 field table against `plan-validate`, `ceremony-tier`, `plan-artifact`, `ceremony-tier-context` and `contracts/commit` (table above); `PlanArtifactRead` returns text/absence/unreadable with no origin; `readPlanContext` returns no origin; `CommitEnvelopeData.degradedScope` is `"plan-absent"` and `COMMIT_SCOPE_SOURCES` holds three values; `CommitEnvelopeData` has no `scopeSource`; `PhaseCommitData.commit` has neither `scopeSource` nor `degradedScope`; a lifecycle completion stages the mapped plan-phase scope union the change folder (`phase.ts`, TC-STAGE-001); `CAPSULE_WRITERS` is the five writers and the three append points are `phase`/`commit`/`verify gates`; `PROMPT_REQUIRED_COMMANDS` holds 34 entries with `state` 32nd, `decisions` 33rd and `sync` 34th; the five prompt surfaces still name `chg-<workItemRef>-plan.yaml`; all five phase-13 pages and the two tier-source pages exist at their declared paths; the scheduler and queue are named as consumers nowhere.

False or unsupported: "the staging envelope carries `scopeSource` and `degradedScope`" for the `commit` and `phase complete` envelopes (finding 1); "the first three stage the contract file only" and "a path outside the `work` paths is refused" (finding 2); the plan's "spec v1.6 / test plan v1.4" provenance and the test plan's "spec v1.6" (finding 4); the header's "47-carrier" sub-total (finding 6).

## Decision routing

- `change`: the disclosure carrier and the seam's provenance return (finding 1) and the completion staging rule (finding 2) are refinements of DEC-22/DM-10 inside the change; they belong in the spec's §8.3/§8.5 and the plan, not in `doc/decisions/**`. DEC-22's "not a third source" argument still holds, so no decision record is routed.
- `system` / precedent-setting: none new.
- `needs_human_input`: **no.** Pass 4 of the five CEO-D-178 authorizes; one further pass remains, and the CEO's own rule parks the lane only after the second extra pass still reads NOT_READY with majors. Note for the PM: findings 1–4 need the specification and test-plan seats, which CEO-D-177/178 did not re-bind — confirm they can author before dispatching pass 5.

## Next remediation target phases

1. specification: findings 1 (carrier and provenance), 2 (staging rule), 5, 8, and the history row in 4.
2. test_planning: findings 1 (TC-WRITE-006 step 6), 2 (step 3), and the version claims in 4.
3. delivery_planning: findings 1 (phase-5 comment and exit criterion), 2 (phase-5 exit criterion), 3 (ceremony-runner instruction), 6 (header sub-total), 7 (re-completion, PM action).
