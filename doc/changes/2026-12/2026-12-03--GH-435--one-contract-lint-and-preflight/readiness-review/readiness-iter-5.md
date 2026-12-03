# Readiness Review Iteration 5

Verdict: NOT_READY
Work Item: GH-435
Date: 2026-12-03
Pause Required: yes

Reviewed afresh on the tree at HEAD `100397bbd`, not as a delta: `chg-GH-435-spec.md` v1.8, `chg-GH-435-test-plan.md` v1.6, `chg-GH-435-plan.yaml` v1.5, `chg-GH-435-pm-notes.yaml`, the ticket `juliusz-cwiakalski/agentic-delivery-os#435` (body, labels, milestone; no comments), the prior records `readiness-iter-1..4.md`, the five delivered modules the carrier table is verified against, and the current-truth pages the change reconciles. `jaiship plan validate GH-435` reads `verdict=valid`, `artifact=yaml:chg-GH-435-plan.yaml`, `readyForDevelopment=true`; `jaiship lint plan GH-435` reads the plan `valid`; `phase list` shows `clarify_scope`, `specification` (20:08:56Z), `test_planning` (20:09:47Z) and `delivery_planning` (20:10:35Z) complete. The tree was clean at the start of the review; the pm-notes gained the pass-4 verdict note at 20:11:41Z while this pass ran (an uncommitted append by the PM, not by this gate). No git operation was performed and no artifact outside this folder was modified.

**Gate-position note.** This is pass 5 — the second and last extra pass CEO-D-178 authorises beyond the three-iteration cap. It is not a stalemate: **7 of the 8 pass-4 findings are closed outright**, including both majors, whose narrowed residuals are gone: the carrier model is now correct against the delivered types, and the "contract file only" claim is replaced by the delivered union rule. The surviving major is a *single clause* the remediation introduced while replacing "the delivered scope refusal", and it contradicts two current-truth pages in as many words. `Pause Required: yes` for one reason only: with no pass 6 authorised, a remaining major stops the workflow and the next move is the CEO's or owner's, not another authoring iteration. No new human decision about scope, seats or design is needed; the fix is author-side text.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Counts (open): 0 critical, 1 major, 4 minor, 4 nit (9).

## Iteration-4 closure (8 numbered findings)

1. **closed** — the carrier model is now named per surface, and every name is verified against the code (table below): `COMMIT_SCOPE_SOURCES`/`CommitScopeSource` widened by one literal, `CommitStagingPlan.scopeSource`/`scopeDegraded`, `CommitEnvelopeData.degradedScope` widened with no `scopeSource` on the envelope, `PhaseCommitData.commit.scopeSource` optional and additive, `PlanArtifactRead` (`ok: true`) with `origin`, and no staging field on `lint plan` or the tier. Both derivation sites reach `origin` through the one seam that already feeds them.
2. **closed** — "the first three stage the contract file only" is gone from spec DM-10 (L276), §8.5 (L298), DEC-22 (L419), AC-F7-5 (L528), test plan §1.1 (L32)/§3.2 (L168)/TC-WRITE-006 (L2037, L2046) and plan phase 5 (L1375–1384, L1449). The delivered rule — mapped plan-phase scope **union the change folder** — is exactly what `phase.ts` L387–391 stages and what `tests/behaviour/phase-staging-scope.test.ts` TC-STAGE-001 asserts; the four lifecycle sentences follow from `LIFECYCLE_PLAN_KINDS` and `planPhaseForLifecycle`. The `stray`/`untrackedNotStaged`/`scopeDrift` clauses match `commit-staging.ts` L54–71. (The clause this replacement introduced is finding 1 below.)
3. **closed** — plan phase 13 (L2441–2451) states the contract-wins rule: the projection whenever a contract exists, the plan document only when none.
4. **closed** — plan v1.5 is authored from spec v1.8 and test plan v1.6 (L5–12), test plan §2 cites spec v1.8 and adds the v1.7 and v1.8 notes (L57), the spec's v1.7 row is relabelled the iteration-3 follow-up (L778), and the test plan's v1.6 history row is present (L3267).
5. **closed** — DM-10's `tier` row requires both `name` and `phases` (L261) and `doneArtifacts` names a declared subset with absent slots absent (L272); both match `plan-validate` L191–227 and L391–395.
6. **persistent (narrowed)** — the shared-family sub-total still does not match its own parts: see finding 6. The totals around it are exact.
7. **closed** — the authoring phases were reopened and re-completed over the final revisions: spec last written 20:05:25Z, test plan 20:07:21Z, plan 20:07:48Z, completions at 20:08:56Z, 20:09:47Z and 20:10:35Z, with commit `a10b16a29` (20:09:24Z) carrying all four artifacts. The completions now cover the revisions the DoD will cite. (The pm-notes' own explanation of the old gap is stale: finding 9.)
8. **closed** — DM-10's `phases[].scope` row (L269) resolves a phase's own `work.phases[].paths`, or its steps' union when the phase declares none, and states that no projected phase is path-less. The empty-both case is refused earlier by `change.coverage.missing` (Appendix C step 3, Appendix F row), so the row no longer overstates.

## The carrier table against the code (the crux)

Every claim in DM-10's carrier table (L280–286), §8.5 (L298), DEC-22 (L419), §16 (L435), AC-F7-5 (L528), test plan §1.1/§3.2/TC-WRITE-006 step 6 and plan phase 5 (L1341–1374) is checked against the delivered modules.

| Spec claim | Verdict | Evidence |
|---|---|---|
| `COMMIT_SCOPE_SOURCES`/`CommitScopeSource` gain `"contract-projection"`; `CommitStagingPlan.scopeSource` carries it | correct and additive | the enum is three literals today (`contracts/commit.ts` L152–153) and `CommitStagingPlan` already carries `scopeSource`/`scopeDegraded` (L216–224); one literal added, no shape change |
| `scopeDegraded` `true` for `plan-absent`/`contract-projection`, `false` for `plan-phase`/`plan-union` | correct and reachable | it is derived from `scopeSource` at `domain/commit-staging.ts` L77, which the plan now declares; widening the enum is enough |
| `CommitEnvelopeData.degradedScope` widens to `"plan-absent" \| "contract-projection"`; the envelope gains no `scopeSource` | correct and additive | `degradedScope?: "plan-absent"` (`contracts/commit.ts` L401); no `scopeSource` on the envelope (L379–402); no test pins the envelope key set (`phase-atomic.test.ts` L428 pins only `reconciliation`) |
| `PhaseCommitData.commit` gains an optional `scopeSource` of type `CommitScopeSource`; `plan-phase`/`plan-absent` disclose on it | correct, additive, and sufficient | the `commit` block has neither field today (L415–423); `phase.ts` builds it at L639–646 from the landed act, whose `staging.scopeSource` is available (`commit-act.ts` L109/L125); `phase.ts` L399–401 already computes the source it passes to the act |
| `PlanArtifactRead` (`ok: true`) gains `origin` typed `PlanArtifactOrigin`; a projected read returns `artifact: {kind: "yaml", path: "chg-<ref>-contract.yaml"}` | correct and implementable | `ok: true` is `{artifact, text}` (`contracts/plan.ts` L342–352) and the adapter constructs it at one place (`adapters/src/file/plan-artifact.ts` L43–49); the `absent`/`unreadable` variants are untouched, as the spec says |
| the projected artifact path reaches `plan validate`'s echo | **verified** | `validatePlan` returns `artifact: read.artifact` on a valid verdict (`plan-validate.ts` L651) and on every invalid one (L589–666); `plan.ts` L84–85 renders the same path in errors; `lint plan` echoes `read.artifact.path` (`lint.ts` L227–228) |
| `readPlanContext` and `readPlanPhase` carry `origin`; both derivation sites read it | **verified reachable** | `readPlanContext` (`edge.ts` L917–932) feeds both `commit`'s `runtime.readContext` and `createPhaseCommitExtension`'s `readPlanPhase` (L1099–1104); `CommitContext` (`commit.ts` L39–44) and `PhasePlanRead` (`phase.ts` L125–129) are the two types it must widen, both in declared files |
| `lint plan` and the ceremony tier consume the projection and carry no staging field | **verified** | `lint plan`'s data is `{changeRef, target, documents:[{path, verdict, errors}]}` only (`lint.ts` L210–247, observed output); the tier contract carries no scope key (`contracts/ceremony.ts` L409–414) |
| the projection is the plan source, not a third source; contract wins | consistent | the exactly-two-sources pin is untouched by the table; DEC-22's argument holds |

Conclusion: **the carrier half of iteration-4 finding 1 is implemented correctly.** What is still unspecified is not a carrier but a shape (finding 3) and one file the type must be exported through (finding 2).

## The staging rule against current truth

- The rule "a completion's staging set is the mapped plan-phase scope union the change folder" is exactly `phase.ts` L387–391 (`[...plan.planPhase?.declaredScopePaths, changeFolder]`) and matches `feature-commit-primitive.md` L25/L57/L99 and `feature-pm-notes-lint-and-phase-transitions.md` L84. The four lifecycle sentences follow: `specification`/`test_planning` have no `LIFECYCLE_PLAN_KINDS` entry and `delivery_planning` maps to `planning`, which a projection never emits, so all three contribute nothing; `delivery` unions every projected `delivery` phase (`commit.ts` L164–205). The evidence is already in this change's own history: the `specification` completion commit staged the spec, test plan, plan and pm-notes together.
- **One clause of the same sentence is false.** "A completion left with nothing stageable is `commit.staging-blocked-untracked`" (plan L1450; test plan step 3 and expected outcome L2046; spec DM-10 L276's "an act left with nothing stageable" inside the completion paragraph) contradicts the delivered completion: `runCommitAct` returns `no-pending-work` in phase mode (`commit-act.ts` L283–286), `phase.ts` turns it into `record-only`/`skipped-no-pending-work` (L694–697) or `intentional-no-op` (L607–620), and `commit.staging-blocked-untracked` is returned **only** by the standalone commit (`commit.ts` L437). Current truth says it in as many words (`feature-commit-primitive.md` L99: "A phase completion in the same situation ... lands the transition alone; it never creates an empty commit"; `feature-pm-notes-lint-and-phase-transitions.md` L84). It is also unreachable in practice: the completion writes its pm-notes transition into the change folder, which is always in the staging set, so the set is never empty. Finding 1.

## Ownership arithmetic (verified mechanically)

- The spec holds **78** acceptance-criteria rows, 78 distinct; the test plan holds **82** case headings, 82 distinct, identical to its §5.1 index (82 rows); §3.1 holds 78 rows equal to the spec's AC set, and every TC a §3.1 row cites exists.
- The plan's ledger names all 78 ACs and all 82 TCs, each exactly once (every `X..YYY` range expanded and diffed both ways); no AC or TC is unowned and none is unknown. The ledger arithmetic is right: AC `0+13+6+14+2+2+7+3+14+4+7+0+6+0 = 78`; TC `1+13+6+18+1+1+7+4+17+4+5+0+5+0 = 82`.
- The plan's declared-entry totals are exact on this document: **412** entries, **304** unique, **394** file entries (288 unique), **18** folders (16 unique), **71** shared paths — re-measured independently, including the newly declared `packages/core/src/domain/commit-staging.ts`.
- The plan holds 14 phases; the test plan holds 82 TCs in 17 families; §3.3 covers all 16 NFRs, §3.2 all 10 DMs and 3 events, §8.1 all 12 risks.

## Findings

1. [major] cross_artifact_consistency / system_spec_consistency / test_traceability — plan phase 5 exit criterion (L1450); test plan TC-WRITE-006 step 3 (L2037) and expected outcome (L2046); spec DM-10 staging paragraph (L276)
   Gap: "a completion left with nothing stageable is `commit.staging-blocked-untracked`" (plan, unambiguously "a completion"; test plan expected outcome "nothing stageable is ..."; spec "an act left with nothing stageable" inside the completion paragraph) is not the delivered behavior on the surface it names. A completion whose pending work is all stray/forbidden returns `no-pending-work` and lands the transition alone (`commit-act.ts` L283–286; `phase.ts` L607–620, L694–697); the code is produced only by the standalone commit (`commit.ts` L437). Two current-truth pages state the opposite in as many words (`feature-commit-primitive.md` L99; `feature-pm-notes-lint-and-phase-transitions.md` L84). The state is additionally unreachable for a completion, because the pm-notes transition the completion writes is always staged. This is the third form of the same sentence in three revisions (v1.5 "contract file only" → v1.7 "the delivered scope refusal" → v1.8 the blocked code), so a coder or PM cannot satisfy the exit criterion without contradicting current truth or changing delivered behavior.
   Suggested remediation target phase: specification, then test_planning and delivery_planning
   Suggested fix: scope the sentence to the act that produces it — "a standalone `commit` whose staging set is empty is refused `commit.staging-blocked-untracked`; a phase completion with nothing left stageable lands its transition alone (`commitSkipped: skipped-no-pending-work`)" — and cite the step that proves each (plan exit criterion to steps 3 and 5, not step 4).

2. [minor] plan_code_area_coverage — plan phase 5 scope (L1403–1424) against `packages/core/src/contracts/index.ts`
   Gap: the provenance type is new and named — the spec and test plan both say "typed `PlanArtifactOrigin`" — so it must be exported through the hand-maintained contracts barrel `packages/core/src/contracts/index.ts` (the `./contracts` subpath, `package.json` L14–17; `PlanArtifactRead` is listed there today). That file is declared only by **phase 2** (L855); phase 5 must edit it and does not declare it, so the phase would ship an undeclared edit and its verify line (`pnpm typecheck`, which resolves `#contracts` through that barrel) depends on it.
   Suggested remediation target phase: delivery_planning
   Suggested fix: declare `packages/core/src/contracts/index.ts` in phase 5 (modify: the `PlanArtifactOrigin` export), and add the export to the phase-5 inventory note.

3. [minor] spec_completeness — spec DM-10 provenance (L278) and §8.5 (L298)
   Gap: the seam's return shape is not fully pinned, and both unpinned doors are load-bearing. (i) `origin`'s requiredness is unstated: the spec contrasts `PhaseCommitData.commit`'s "optional `scopeSource`" with a bare "gains `origin`", which reads as required — and a required field means every `ok: true` constructor outside `packages/**/src` must add it (`tests/fixtures/plan/harness/index.ts` L109–116, L188–204; `plan-validate.test.ts` L113/L158; `plan-members.test.ts`, `plan-members-bounds.test.ts`, `queue-members-dependency.test.ts`, `plan-performance.test.ts`, `cross-repository-contract.test.ts`) — none of which is declared, and no gate would catch the omission because `pnpm typecheck` covers `packages/*/src` only. (ii) What `planPresent` reads for a projection is unstated: `readPlanContext`'s early return discards the phases when it is false (`edge.ts` L927), so carrying the projected phases forces `true`, and `true` then also drives the default current phase at `edge.ts` L1246 and the `degradedScope` formula at `commit.ts` L328. Two implementations satisfy the text with different observable defaults.
   Suggested remediation target phase: specification
   Suggested fix: say "`origin` is required on the `ok: true` variant; a projection returns `planPresent: true` with its phases and `origin: "contract-projection"`", and state that the derivation reads `origin`, not `planPresent`, so the default current phase is unchanged for a plan-less folder.

4. [minor] cross_artifact_consistency — plan stop trigger (L628) against DM-10 (L278) and plan phase 5 (L1359–1374)
   Gap: the stop trigger tells the coder to stop if "the contract-origin disclosure is dropped, the scope-source enum or its disclosure is declared outside `packages/core/src/contracts/commit.ts`", but v1.8 places the origin signal — `PlanArtifactOrigin` and the `ok: true` field — in `packages/core/src/contracts/plan.ts`, and phase 5 requires exactly that. Declaring it where the spec says is therefore readable as tripping the trigger.
   Suggested remediation target phase: delivery_planning
   Suggested fix: scope the trigger to the scope-source enum and its `scopeSource`/`degradedScope`/`scopeDegraded` carriers, and name `plan.ts` as the declared home of `PlanArtifactOrigin`.

5. [minor] cross_artifact_consistency — plan phase 5 exit criteria step citations (L1448–1453) against TC-WRITE-006 (L2035–2041)
   Gap: the criteria cite the wrong steps: the `origin`/`artifact.path` assertion (L1448, "step 1"; it is step 6), the stray/`scopeDrift` assertions (L1450, "step 4"; they are steps 3 and 5), the `lint plan`/tier assertions (L1451, "step 5"; step 6) and the live-tree isolation (L1453, "step 6"; step 7). A coder verifying against the cited steps will not find the evidence the criterion requires.
   Suggested remediation target phase: delivery_planning
   Suggested fix: re-cite 6, 3 and 5, 6, 7 respectively.

6. [nit] cross_artifact_consistency — plan shared-file declaration (L248–268), DoR iteration-4 finding 6
   Gap: the sub-total still does not match its own parts. Measured on this document: 42 files by phases 4 and 9 alone; **6** more also by 13 (not 5 — `tests/checks/doc-conformance.test.ts` is the sixth and is named separately); **2** more also by phase 1 (`doc/spec/features/feature-metrics.md`, `doc/spec/features/feature-install-lifecycle.md`, omitted from the sub-total though named elsewhere in the list); and `tests/behaviour/contract-events.test.ts` in the same set is not a family file. The 47 count-carrying family files are therefore **all** declared by 4 and 9, plus the two declarer lists = 49 shared family paths — not "48", and there is no "one declared by a single phase". The exact totals (412/304/394/288/18/16/71) are unaffected.
   Suggested remediation target phase: delivery_planning
   Suggested fix: read "49 shared family paths — the 47 count-carrying files, all declared by 4 and 9, plus the two declarer lists", or drop the sub-total and keep the measured 71.

7. [nit] plan_doc_update_coverage — plan phase 13 requirement block (L2385–2416) against the pages it lists (L2493, L2501, L2531)
   Gap: three current-truth sentences the carrier model changes are named only as scope entries, with no requirement: `feature-plan-schema.md` L176 ("a ref with no plan artifact ... is `plan.artifact.missing`") becomes false for a contract-only ref; `feature-commit-primitive.md` L58/L95 enumerate `degradedScope: "plan-absent"` only; `feature-pm-notes-lint-and-phase-transitions.md` L86 enumerates the completion's `commit` block without `scopeSource`. A doc-syncer working from the plan's requirements alone would reconcile the scope-source rule and leave the three enumerations stale.
   Suggested remediation target phase: delivery_planning
   Suggested fix: add one clause per page naming the sentence that changes (the missing-plan verdict, the widened `degradedScope`, the completion's `scopeSource`).

8. [nit] provenance — test plan frontmatter `last_updated` (L5)
   Gap: `last_updated: "2026-12-03T23:55:00Z"` claims a revision time roughly three and a half hours after the tree: the file was last written at 20:07Z and this gate ran at 20:16Z. The v1.6 history row dates the revision 2026-12-03 with no time, so the metadata and the history disagree with the artifact's own commit.
   Suggested remediation target phase: test_planning
   Suggested fix: record the actual revision time (or omit the time), consistent with the commit that carries it.

9. [nit] pm-notes record — `chg-GH-435-pm-notes.yaml`, the pass-4 verdict note (L656–659; appended at 20:11:41Z, uncommitted while this pass ran)
   Gap: the note explains pass-4 finding 7 as "a timezone artifact: the commit is stamped 20:51 local against a 19:50Z completion, which is the same instant plus one hour". `20:51+01:00` is `19:51Z`, 29 seconds after the cited completion, not an hour; and the gap is now genuinely closed by the 20:08–20:10Z re-completions, so the explanation is both wrong and superseded. Because it is the PM's in-flight record, this is a hygiene note rather than an artifact defect: do not build to it, and amend it if the lane proceeds.
   Suggested remediation target phase: delivery_planning
   Suggested fix: record the re-completion as the closure (phases re-completed at 20:08:56Z, 20:09:47Z, 20:10:35Z over artifacts last written at 20:05:25Z, 20:07:21Z, 20:07:48Z) rather than the timezone explanation.

## Decision routing

- `change`: finding 1's correction (attributing the empty-staging code to the standalone act) and findings 2–7 are refinements of DEC-22/DM-10 inside the change; they belong in the spec's §8.3/§8.5, the test plan and the plan, not in `doc/decisions/**`. DEC-22's "not a third source" argument still holds and the exactly-two-sources pin does not move, so no decision record is routed.
- `system` / precedent-setting: none new. The widened `CommitEnvelopeData`/`PhaseCommitData`/`PlanArtifactRead` shapes are additive and are recorded in DM-10 and the spec's history.
- `needs_human_input`: **yes, one decision — what happens next, not what to build.** CEO-D-178 authorises no pass 6 and forbids delivery without `READY`; this pass returns `NOT_READY` with one major. The lane therefore parks. The options are the CEO's or owner's: (A) authorise one corrective edit in `delivery_planning` + `test_planning` (finding 1 only) and a single confirmation pass; (B) accept the one clause as written and record a deviation against the exit criterion — not available as a DoR bypass, because the clause asserts behavior and the definition of done would be checking a claim the tool does not make; (C) hold the lane. No scope, seat or design question is open.

## Next remediation target phases
1. specification: finding 1 (the `staging-blocked-untracked` sentence, L276) and finding 3 (the seam's return shape).
2. test_planning: finding 1 (TC-WRITE-006 step 3 and expected outcome) and finding 8 (the revision time).
3. delivery_planning: findings 1 (phase-5 exit criterion), 2 (the contracts barrel), 4 (the stop trigger), 5 (step citations), 6 (the shared sub-total), 7 (the three page statements) and 9 (the PM record).

**If any major survives, the lane must park.** One does. Pass 5 is exhausted; there is no authorized pass 6.
