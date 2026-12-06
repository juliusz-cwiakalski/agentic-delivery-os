# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-435
Date: 2026-12-03
Pause Required: yes

Reviewed afresh on the tree at HEAD `b28364254` (clean working tree), not as a delta: `chg-GH-435-spec.md` v1.5, `chg-GH-435-test-plan.md` v1.4, `chg-GH-435-plan.yaml` v1.3, `chg-GH-435-pm-notes.yaml`, the ticket `juliusz-cwiakalski/agentic-delivery-os#435` (no comments), the prior records `readiness-iter-1.md` and `readiness-iter-2.md`, and the delivered code the projection touches. `jaiship plan validate GH-435` reads `verdict=valid`, `readyForDevelopment=true`, `tier=full`; `jaiship lint plan GH-435` reads `valid`; `phase list` shows `specification` completed 18:57:50Z, `test_planning` 19:00:00Z and `delivery_planning` 19:00:51Z, each after its remediated artifact (18:42Z, 18:47Z, 18:50Z). No git operation was performed and no artifact outside this folder was modified.

**Gate-position note.** This is iteration 3 of the cap the change declared (`pm-notes`, "DoR remediation plan, iteration cap 3"). Three of the blocking gaps below are the same gaps as iterations 1 and 2, and two of them were introduced or left by the iteration-3 remediation. That is a stalemate on the same class of defect, so the verdict sets `Pause Required: yes`: a fourth automated loop is not the remedy, and the authoring seats that would have to fix the specification and the plan (`@spec-writer`, `@plan-writer`) are not among the seats the CEO's CEO-D-177 authorization moved to an available provider (`pm-notes`, blocker note).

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

Counts (open): 0 critical, 6 major, 7 minor, 4 nit (17). Of these, 5 are persistent from iteration 2 (findings 3, 4, 6, 8, 11 below) and 12 are new or newly separated. Closed from iteration 2: 13 of 18.

## Iteration-2 closure (18 numbered findings)

The iteration-2 record's own header says "19 open findings (0 critical, 7 major, 5 minor, 7 nit)". Its findings list holds **18** numbered items — 6 major, 5 minor, 7 nit — and the prompt's count repeats the header. The list is the truth; the header arithmetic is wrong by one major and one total. This is a record-keeping defect in the prior verdict, not in the change artifacts; it is not counted as a finding. Closure below is against the 18 numbered findings.

1. **closed** — phase 5 `scope.files` now declares `packages/core/src/contracts/commit.ts` (L1251) and `packages/adapters/src/file/ceremony-tier-context.ts` (L1252); both exist at the base and are the files that hold `COMMIT_SCOPE_SOURCES`/`degradedScope` (`commit.ts` L152, L401) and the tier's plan read (`ceremony-tier-context.ts` L89–98). Phase 5's comment now names `commit.ts` as the disclosure home (L1227–1228). Residual: the port-inventory declaration for phase 4 (finding 15 below).
2. **closed, with a nit** — `tests/fixtures/ports/v1-contract-inventory.json` is declared in phases 2 (L783), 3 (L898), 4 (L1133) and 5 (L1265), which is the right artifact and the right reader (`tests/structure/port-contract-inventory.test.ts` `compareInventory` L85–108); phases 2 and 5 genuinely add contract export names. Phase 4's declaration is not evidenced (an enum-value widening adds no export name) and phase 3's rationale names phase 4's edit (finding 15). The header's entry totals were not moved (finding 13).
3. **persistent** — DM-10/DEC-22 now exist and state a read model, but it is not implementable as written: the `tier` fields invert the delivered semantics, required `delivery.plan.v1` fields are absent, `weightClass`/`leases` contradict DM-2 and §13, and the disclosure is named but never defined (findings 1 and 5 below).
4. **persistent** — spec v1.5 and test plan v1.4 close the specification and test halves (AC-F7-5 names the five surfaces; TC-WRITE-006 step 5 defers the prompt half to TC-INV-005). The delivery half is open: phase 11 still marks `reviewer.md` and `doc-syncer.md` conditional, and `tests/checks/contract-prompt-surfaces.test.ts` is declared by no phase (finding 3).
5. **closed** — the contract-wins rule is in DM-10 (L253), §8.5 (L263), DEC-22 (L384), Appendix G (L719), phase 5's comment (L1211–1216) and exit criterion (L1296); phase 6 `dependsOn: [4, 5]` (L1335); TC-WRITE-006's preconditions add the both-present fixture. Residual nit: phase 13's `feature-commit-primitive.md` annotation still says "when no plan exists" (finding 14).
6. **persistent** — the five pages are now declared (`feature-commit-primitive.md`, `m1/commands/commit.md`, `m1/commands/phase.md`, `m1/man-page.md` in phase 13 L2326–2329, `doc/guides/ceremony-runner.md` L2324, `feature-ceremony-runner.md` in phase 1 L625), and each exists at the declared path and genuinely states the scope source. The spec's own §16 row still reads "Commit primitive | Consumed (no contract change …)" (finding 7).
7. **closed** — no "phase 12" or "phase 10" citation of TC-DOCS-002 remains; §2 (L52) and every §5/§7 row read phase 13.
8. **persistent** — the unsourced "six" is gone, but the replacement sentence introduces a different unsourced figure: "the five delivered producer kinds" exists in no source; the capsule declares five *writers* (`contracts/capsule.ts` L63), and the producer port is consumed by three commands (finding 11).
9. **closed** — F-11 (L154), AC-F11-1 (L528) and TC-CARD-001 step 4 (L2555) record the role as the commit primitive's `Role:` trailer, with the closed `contract.written` payload carrying no role.
10. **closed** — DM-4 (L247) states the derivation (check id + subject path or command + section), the next-free-number rule and the collision refusal; NFR-12 (L286) is scoped to stored identifiers and disclaims envelope-only collision-freedom.
11. **persistent** — AC-F12-2 and §18/§19 split the registration obligations correctly, and the plan's stop trigger (L523) states the split. But TC-DOCS-002's title, case name, notes and step 6 still place the whole case in plan phase 13 and assert the phase-13 commit only, while its M6 pages are carried by phases 4 and 9; and phase 13's exit criterion (L2355) still demands an index row for "every new page" (findings 10 and 17).
12. **closed** — §2 (L57) and §7 (L3183) read `DEC-1..DEC-22`.
13. **closed** — the validation checklist (L769) reads "AC-F7-1 through AC-F7-5".
14. **closed** — Appendix D row 3 (L671) reads "a miss; an off-allowlist vector is `change.command.not-allowed`"; the other rows read "a mechanical `RFIND-`, exit 1".
15. **closed** — the DM-2 row (L160) names TC-CONTRACT-010; the API coverage sentence (L173) names TC-WRITE-006 and TC-MIGRATE-003.
16. **closed** — the declaration rule (L151–163) now reads "exists at the base OR is an earlier phase's `add`", with the eight riding entries named.
17. **closed** — the v1.1 bullet points at DEC-21 and states no rule of its own (L83).
18. **closed** — the §17.12 heading and paragraph label AC-G1-13 a traceability roll-up, and the test plan's §3.1 row says so.

## Findings (open)

1. [major] spec_completeness — spec §8.3 DM-10 (L253), §8.5 (L263), DEC-22 (L384); test plan §3.2 DM-10 row (L168)
   Gap: the synthesized read model cannot be implemented without inventing fields, and three of its clauses contradict the delivered model. (i) **tier is the wrong type and ignores the variant.** `PlanTierDeclaration.phases` is a list of 1-based indices into `CANONICAL_PHASE_IDS` (`ceremony-tier.ts` `canonicalSubset`, L60–70; `feature-ceremony-runner.md` §3.8: "resolved against the canonical eleven"). "`tier.name: full` with the phase list from the contract's phases" would project `PH-01..PH-nn` ordinals as lifecycle indices: ordinals above 11 emit `unresolved-phase` findings, and 1–11 silently narrow the ceremony set to the wrong lifecycle phases. The hardcoded `full` also contradicts the recorded pm-notes `variant`: a `lite` change would carry a spurious `tier-mismatch` finding on every contract-only change, and the engine's own rule is "the variant governs". (ii) **required `delivery.plan.v1` fields are missing.** `validatePlan` requires `schemaVersion`, each phase's `title`, a `kind`, and a non-empty `scope` (`plan-validate.ts` L404–470); `edge.ts` `planPhasesOf` (L895–916) drops any phase lacking `id` and `title`. DM-10 lists ordinal, kind and paths but no `schemaVersion`, no `title` and no `scope` key, so a literal implementation yields zero phases and an empty scope. (iii) **`weightClass` and `leases` contradict the contract's own work section.** DM-10 fixes `weightClass: standard` and "no `leases`", while DM-2 (L245), Appendix B row 6 (L648) and §13 (L339) move `leases`, `weightClass` and `doneArtifacts` into `work` "unchanged in name and meaning", and F-1 (L144) omits them entirely — the work section has three different definitions. (iv) **the disclosure is named, never defined.** `PlanArtifactRead` returns text/absence/unreadable, `PlanValidateData` has no origin field, and `CommitEnvelopeData.degradedScope` is typed `"plan-absent"` (`contracts/commit.ts` L401), so the key, value and carrier of "the synthesized disclosure" for the commit envelope, `lint plan` and the queue are unspecified. Also undefined: whether the seam synthesizes canonical YAML text (so `lint plan` reports `artifact: chg-<ref>-plan.yaml`, a file that does not exist) or widens the seam's return type.
   Suggested remediation target phase: specification
   Suggested fix: add a field-by-field projection table (schemaVersion, id, title, kind, the scope key, leases/weight/doneArtifacts sourced from the contract or their declared defaults, and the lifecycle mapping); derive `tier.name` from the pm-notes `variant` and either leave `tier.phases` empty or declare a real lifecycle subset; reconcile F-1, DM-2, Appendix B and §13; name the disclosure key and value for each envelope and the seam's new return contract.

2. [major] cross_artifact_consistency — spec AC-F7-5 (L493); test plan TC-WRITE-006 step 3 and its expected outcome; plan phase 5 exit criterion (L1292); DEC-22 (L384), DM-10 (L253)
   Gap: all three artifacts assert that `specification`, `test_planning`, `delivery_planning` and `delivery` complete "against the projection"/"with the contract projection". DEC-22 gives every synthesized phase `kind: delivery`, and `planPhaseForLifecycle` maps only `delivery → delivery` and `delivery_planning → planning` (`commands/commit.ts` L164–167). With no `planning`-kind phase, `delivery_planning` matches nothing, and `specification` and `test_planning` are not in `LIFECYCLE_PLAN_KINDS` at all, so all three resolve `planPhase === undefined` and stage `plan-absent` (`phase.ts` L400). The test plan's step 3 ("assert each completes with the contract projection") cannot pass as written, and the plan's exit criterion repeats it.
   Suggested remediation target phase: specification, then test_planning and delivery_planning
   Suggested fix: define the lifecycle mapping explicitly — either a declared planning-kind projection per lifecycle phase, or the statement that only `delivery` carries the work-path scope and the other three complete `plan-absent` — then align AC-F7-5, TC-WRITE-006 step 3 and phase 5's exit criterion to that one rule.

3. [major] plan_coverage — plan phase 11 `scope.files` (reviewer.md, doc-syncer.md annotations) and exit criteria (L2116–2119); plan header L25–27; test plan TC-INV-005 (L2306–2328, L3161)
   Gap: spec AC-F7-5 makes the five prompt surfaces (including `reviewer.md` and `doc-syncer.md`) required phase-11 edits through `@toolsmith`, with one test case per prompt rule. The plan's header says so, but the phase body still marks both files "conditional, read-and-classify", its exit criterion asks only for "the per-file classification of the conditional definitions", and `tests/checks/contract-prompt-surfaces.test.ts` — named in the plan header and required by TC-INV-005's command — appears in no phase's scope and in no phase's verify line. A coder following the plan can leave two of the five surfaces naming `chg-<ref>-plan.yaml`, create no prompt test, and still satisfy every exit criterion; the ticket's first Done-when stays unproven.
   Suggested remediation target phase: delivery_planning
   Suggested fix: mark `reviewer.md` and `doc-syncer.md` required (delete "conditional"), add `tests/checks/contract-prompt-surfaces.test.ts` to phase 11's `scope.files` and its verify line, and add an exit criterion requiring one passing case per prompt surface.

4. [major] plan_coverage — plan phase 4 AC ownership paragraph (L931–934), phase 5 AC ownership paragraph (L1188), ledger (L408–411, L434–437)
   Gap: the ledger and the v1.3 header move AC-G1-8 to phase 5, but phase 4's paragraph still reads "AC ownership (15) … AC-G1-6 and AC-G1-8" and phase 5's reads "AC ownership (1): AC-F7-5". AC-G1-8 is therefore named by the phase that no longer owns it and is not named by the phase the ledger assigns it to; the two paragraph counts (15 and 1) disagree with the ledger (14 and 2). The plan's own claim that "every AC is named by exactly one phase" is false for AC-G1-8, which is exactly the kind of drift the ledger exists to prevent.
   Suggested remediation target phase: delivery_planning
   Suggested fix: remove AC-G1-8 from phase 4's paragraph and read the count as 14; add it to phase 5's paragraph and read the count as 2.

5. [major] plan_code_area_coverage — spec §16 row (L390), DM-10 (L253), DEC-22 (L384); plan stop trigger (L534); phase 5 `scope.files` (L1248–1267)
   Gap: the spec's component table makes the scheduler and queue consumers of the projection, DEC-22 says they "see the same projection", and the plan's own stop-and-report trigger names "the scheduler and queue reads", yet no phase declares `packages/core/src/domain/queue-weight.ts`, `queue-readiness.ts` or `queue-precedence.ts`, the scheduler facts producer, or any queue test. The queue's plan fact is an injected value (`QueuePlanFact`; `edge.ts` L6914, L7124; `production.ts` L3265 composes `plans: {}`), not a read through `readPlanArtifact`, so the files phase 5 declares cannot make the claim true. As delivered, a contract-only change stays `heavy`/`tier-unknown` in the queue, while the spec claims the bridge un-degrades it.
   Suggested remediation target phase: delivery_planning (and specification if the claim is withdrawn)
   Suggested fix: either declare the queue/scheduler readers and their tests in phase 5 (and say how an injected fact is populated from the projection), or remove the scheduler/queue claim from DM-10, §8.5, DEC-22, §16 and the plan trigger and record the consequence in NG.

6. [major] system_spec_consistency / plan_doc_update_coverage — `doc/spec/features/feature-scheduling-engine.md` L72–74 and L125–127; declared by no phase
   Gap: the current-truth scheduling page says `tier-known` "prefers the validated plan tier and falls back to the triage-label proxy only when no plan artifact exists", and "an invalid, unreadable, or absent plan resolves to `heavy`". Under DEC-22 a contract-only change has no plan artifact but does resolve tier and weight from the projection, so the page states the opposite of the delivered behavior — and the page appears in no phase's scope.
   Suggested remediation target phase: delivery_planning
   Suggested fix: declare the page in phase 13 and state the projection's tier and weight source (or record why the page's rule is unchanged if the queue claim is withdrawn, which then collapses into finding 5).

7. [minor] cross_artifact_consistency — spec §16 (L400) against DM-10 (L253), AC-F7-5 (L493) and plan phase 5 (L1259–1261)
   Gap: "Commit primitive | Consumed (no contract change unless the declared trailers need one)" contradicts the change's own component row three lines above it ("Contract projection … the commit primitive … | New") and phase 5's edits of `commands/commit.ts`, `contracts/commit.ts` and `commands/phase.ts`. A reader of §16 cannot tell whether the commit primitive's contract changes.
   Suggested remediation target phase: specification
   Suggested fix: change the row to "Updated (scope source, `degradedScope` disclosure and `contract` scope origin)".

8. [minor] cross_artifact_consistency — spec AC-F7-5 (L493) tool clause; plan phase 5 comment (L1226) and exit criterion (L1294)
   Gap: `dod_check` is `.opencode/agents/pm.md` step 9 — a prompt rule, not a tool projection. AC-F7-5 still lists it beside `lint plan` and the ceremony tier as a reader, and phase 5's comment ("dod_check, whose read is the `phase` family's projection") and exit criterion repeat the tool framing, while the test plan (L118, TC-WRITE-006 step 5) correctly scopes the tool half to `lint plan` and the ceremony tier. The same criterion carries the prompt rule separately, so the clause is both redundant and wrong.
   Suggested remediation target phase: specification, then delivery_planning
   Suggested fix: delete `dod_check` from the tool list in AC-F7-5 and from phase 5's comment and exit criterion; the five-prompt clause already carries it.

9. [minor] test_traceability — test plan TC-WRITE-006 steps 1–6 and expected outcome; §3.2 DM-10 row (L168)
   Gap: the case asserts paths, `edit` values, origin, contract-wins, the commit, the four phases, the outside refusal and "synthesizes the DEC-22 read model" as a single abstraction. It never asserts the synthesized ordinal, kind, tier, weight, leases, step-path inheritance, `access: read` passthrough or the exact disclosure key, and step 5 asserts that `lint plan` carries "the contract-origin disclosure" when no envelope defines such a field. The read model's field-by-field claims (DM-10) are therefore untraced, so a wrong tier or a dropped `weightClass` would pass.
   Suggested remediation target phase: test_planning
   Suggested fix: add one assertion per synthesized field, and name the exact key and value each consumer's envelope carries.

10. [minor] test_traceability — test plan TC-DOCS-002 title, case name, notes and step 6 (L2598–2637); §7 row (L3168)
    Gap: the split of AC-F12-2 is applied in step 2, but the title, case name, notes and step 6 still say the case executes in plan phase 13 and asserts "the phase-13 commit content". The two M6 reference pages it covers are carried by phases 4 and 9, and phase 4's own forbidden-literals run already requires its page's registry entry. A case that inspects only the phase-13 commit cannot assert them, so the case is self-contradictory and would either fail or silently skip the M6 half.
    Suggested remediation target phase: test_planning
    Suggested fix: assert the M6 registration in the phase-4 and phase-9 commits (or as a tree invariant), and keep the phase-13 commit assertion for the current-truth pages only.

11. [minor] spec_completeness — spec F-5 (L148) and §8.2 EVT-GATE-OUTCOME (L236)
    Gap: "the five delivered producer kinds are `phase.transition`, `commit.landed`, `gate.outcome`, `change.classified` and `contract.written`" exists in no source. `CAPSULE_WRITERS` is `phase`, `commit`, `verify`, `closeout`, `contract` (`contracts/capsule.ts` L63), and the non-gating `CapsuleProducerPort` is consumed by `phase`, `commit` and `verify gates` (`feature-capsule.md` L312). The sentence replaced one unsourced count with another, which is the defect iteration 2 raised.
    Suggested remediation target phase: specification
    Suggested fix: cite `CAPSULE_WRITERS` and the three producer-port consumers, or state the gating rule with no count.

12. [minor] plan_doc_update_coverage — `doc/spec/features/feature-ceremony-runner.md` §3.8 (L192–206); declared only in phase 1 (L625) for the error-total phrases
    Gap: §3.8's source table says the tier input is `delivery.plan.v1`'s required `tier`; under DEC-22 a contract-only change has no plan document. Phase 1 edits only the total phrases the phrase table pins, so the tier-source row is not reconciled, while the plan claims the tier reads the projection with no third vocabulary.
    Suggested remediation target phase: delivery_planning (or specification if the claim is withdrawn)
    Suggested fix: declare the page in phase 13 for §3.8's source row and state that the tier declaration is projected when no plan exists, or state why the row remains accurate.

13. [minor] cross_artifact_consistency — plan header "SHARED-FILE DECLARATION" (L171–175)
    Gap: the header states "399 declared entries, 294 unique: 381 file entries (278 unique) and 18 folder entries (16 unique) … 69 paths declared by more than one phase". Measured on v1.3 the document holds 409 entries, 301 unique (391 file entries / 285 unique; 18 folders / 16 unique) with 70 shared paths. The drift is exactly the five PM edits: +2 phase-5 files, +4 fixture declarations, +4 phase-13 pages. The port-inventory fixture is now declared by phases 2, 3, 4 and 5 and is not named among the shared registration surfaces.
    Suggested remediation target phase: delivery_planning
    Suggested fix: restate the totals from the document and add `tests/fixtures/ports/v1-contract-inventory.json` (2, 3, 4, 5) to the shared-path list.

14. [nit] cross_artifact_consistency — plan phase 13 annotation for `doc/spec/features/feature-commit-primitive.md` (L2329)
    Gap: "the scope source resolves the contract when no plan exists" restates the pre-DEC-22 condition. The rule is that the contract wins whenever a contract exists, including beside a leftover plan — the exact case finding 5 was about.
    Suggested remediation target phase: delivery_planning
    Suggested fix: "resolves the contract whenever a contract exists; `plan-absent` keeps its meaning for a folder with neither".

15. [nit] plan_code_area_coverage — plan phase 3's fixture annotation (L898) and phase 4's (L1133)
    Gap: phase 3's rationale names "the writer-role enum's new exports", but the enum is phase 4's edit; phase 4 only widens `CHANGE_WRITER_ROLES` values, which adds no export name, so its fixture declaration is not evidenced. Phases 2 and 5 are the phases that add contract export names.
    Suggested remediation target phase: delivery_planning
    Suggested fix: name phase 3's own widened grammar-value exports as the reason; keep the fixture in 2 and 5 and either justify or drop it in 4.

16. [nit] spec_completeness — spec F-5 (L148)
    Gap: "the one exception is the typed change-folder write's `change.classified`" is imprecise: a contract write is also a typed change-folder write, and its `contract.written` append is gating (§8.2, DEC-17, AC-F7-4).
    Suggested remediation target phase: specification
    Suggested fix: "the one exception is the typed change-folder write, whose append refusal is the write's refusal (T1's `change.classified`; this change's `contract.written`)".

17. [nit] cross_artifact_consistency — plan phase 13 exit criterion (L2355)
    Gap: "every new page … carries exactly one `doc/00-index.md` row" is the unsplit rule; the two M6 reference pages owe a registry entry and a help-coverage row and take an index row only when current truth (AC-F12-2; the plan's own trigger L523 states the split correctly).
    Suggested remediation target phase: delivery_planning
    Suggested fix: "every new current-truth page gains its registry entry and one index row; every new M6 reference page gains its registry entry and its help-coverage row".

## The PM's five mechanical edits, judged on the tree

1. **Phase 5 declares `packages/core/src/contracts/commit.ts` and `packages/adapters/src/file/ceremony-tier-context.ts` (L1251–1252).** SOUND. Both exist at the base; both are annotated `modify`; both are genuinely written by this phase — `commit.ts` holds `COMMIT_SCOPE_SOURCES` (L152) and `CommitEnvelopeData.degradedScope` (L401), and `ceremony-tier-context.ts` L89–98 is the tier's own plan read (the tier does not go through `readPlanArtifact`). Phase 5's comment names the correct disclosure home (L1227–1228).
2. **The contract-wins sentence (L1211–1216, L1296).** SOUND on its own terms and consistent with DEC-22 and Appendix G: a folder holding both reads the contract; a folder holding neither stays `plan-absent`. It does not repeat the defect outside it (finding 14).
3. **Phase 6 `dependsOn: [4, 5]` (L1335).** SOUND. 5 depends on 4 and 6 on 4 and 5; the graph stays acyclic, and the dependency is coherent: a migrated change's conversion only makes sense where the projection already reads the contract, since the migration leaves the plan behind.
4. **The port-inventory fixture in phases 2, 3, 4 and 5.** DIRECTIONALLY CORRECT, PARTLY UNEVIDENCED. The fixture is the right registration artifact and `tests/structure/port-contract-inventory.test.ts` is its only reader (`compareInventory` names an unexpected module or export). Phase 2 adds the new contracts module and phase 5 adds contract exports, so both are genuine. Phase 4's enum-value widening adds no export name, and phase 3's annotation attributes its declaration to phase 4's edit (finding 15); the plan's own entry totals were not updated (finding 13).
5. **The four phase-13 pages: `feature-commit-primitive.md`, `m1/commands/commit.md`, `m1/commands/phase.md`, `m1/man-page.md` (L2326–2329).** SOUND. All four exist at exactly those paths (the man page is `doc/planning/oss-tooling/milestones/m1/man-page.md`, not under `commands/`), and each genuinely states the scope source (`man-page.md` L66, `commands/commit.md` L30/L77/L146, `commands/phase.md` L32, `feature-commit-primitive.md` L25/L51/L58/L95). The fifth page finding 6 named, `feature-ceremony-runner.md`, is declared in phase 1 for the error-total phrases only, so its §3.8 tier-source row is left stale (finding 12).

Net: three edits are clean, one is directionally right but unevidenced in one phase and unaccompanied by the header totals, and one is clean but leaves the sibling page's tier section unreconciled. None of the five added, removed, renumbered or reordered a phase, AC or TC. The defect the PM declared — a plan partly authored by the PM — is real but did not by itself produce the blocking gaps: findings 1, 2, 3, 5 and 6 are specification and phase-11 defects the PM inherited, and finding 4 was introduced by the AC-G1-8 move these edits narrate.

## Ownership arithmetic (verified mechanically)

- The spec holds 78 acceptance-criteria rows, 78 distinct (F1 11, F2 7, F3 5, F4 6, F5 8, F6 3, F7 5, F8 3, F9 6, F10 5, F11 2, F12 3, G1 14). The test plan holds 82 case headings, 82 distinct, identical to its §5.1 index (82 rows). §3.1 holds 78 rows, one per AC, each naming at least one TC, and the AC set equals the spec's exactly.
- The ledger's arithmetic is right: AC 0+13+6+14+2+2+7+3+14+4+7+0+6+0 = 78; TC 1+13+6+18+1+1+7+4+17+4+5+0+5+0 = 82. Every family count matches (F1 11 = 11, F2 7 = 7, …, G1 14 = 14; TC families sum to 82).
- The ownership **holds per ledger** but not per phase paragraph: AC-G1-8 is still named in phase 4's paragraph while the ledger assigns it to phase 5, whose paragraph omits it (finding 4). No AC or TC is orphaned by the ledger itself.
- The plan's other stated counts are correct: 14 phases; 78 ACs (77 in-change + AC-G1-2); 82 TCs in 17 groups; 16 NFRs; 12 risks; 22 decisions; DM-1..DM-10; three events; sixteen Appendix F rows (9 → 25); `PROMPT_REQUIRED_COMMANDS` 34 today with `state` 32nd, `decisions` 33rd and `sync` 34th.
- The plan's declared-entry counts are stale: 409 entries / 301 unique (391 files / 285 unique; 18 folders / 16 unique; 70 shared paths) against the header's 399 / 294 / 381 / 278 / 18 / 16 / 69 (finding 13).

## Facts re-verified on the tree (HEAD `b28364254`, product base per pm-notes)

True: `plan validate` valid/ready-for-development and `lint plan` valid on a clean tree; the three authoring phases completed after their artifacts; `COMMIT_SCOPE_SOURCES` holds `plan-phase`, `plan-union`, `plan-absent` (`contracts/commit.ts` L152) and `degradedScope` is typed `"plan-absent"` (L401); `LIFECYCLE_PLAN_KINDS` maps only `delivery` and `delivery_planning` (`commands/commit.ts` L164–167); `planPhaseForLifecycle` falls back to `undefined` for an unmapped lifecycle phase and `phase.ts` L400 then reads `plan-absent`; `PlanTierDeclaration.phases` are canonical-11 indices (`ceremony-tier.ts` L60–70); `validatePlan` requires `schemaVersion`, a known `tier.name`, and per-phase `title`, `kind` and non-empty `scope`; `planPhasesOf` drops a phase without `id` and `title`; the ceremony tier's plan read is `ceremony-tier-context.ts` L89–98, not `readPlanArtifact`; queue plan facts are injected (`QueuePlanFact`) and `production.ts` L3265 composes `plans: {}`; `CAPSULE_WRITERS` is the five writers (`contracts/capsule.ts` L63); the five prompt surfaces still name `chg-<workItemRef>-plan.yaml` at `pm.md` step 9, `coder.md` L29/L85/L119, `run-plan.md` L39/L67, `reviewer.md` L93/L227 and `doc-syncer.md` L32; all five phase-13 pages and the two phase-5 files exist at the declared paths; `feature-scheduling-engine.md` L72–74/L125–127 states the pre-projection tier and weight rules and no phase declares it.

False or unsupported: the synthesized read model as a complete field list (finding 1); "the four lifecycle phases … against the projection" (finding 2); `dod_check` as a tool projection (finding 8); "the five delivered producer kinds" (finding 11); "the scope source resolves the contract when no plan exists" (finding 14); the header's 399/294 totals (finding 13).

## Decision routing

- `change`: the projection's field table, the tier derivation from the pm-notes variant, the lifecycle mapping and the disclosure key (findings 1 and 2) belong in DM-10/DEC-22 and the spec's §8.3/§8.5; the scheduler/queue scope (finding 5) and its consequence in NG.
- `system` / precedent-setting: none new. DEC-22 already keeps the ceremony tier to its two delivered sources, so no `doc/decisions/**` record is required while the projection stays a synthesized plan and not a third vocabulary. If the tier is instead given a contract source proper, the `feature-ceremony-runner.md` pin moves and that choice must route to `@decision-advisor`.
- `needs_human_input`: **yes.** The gate is at its declared cap with findings 3, 4, 5, 6 and 8 persistent or newly open on the same class of defect as iterations 1–2, and the two seats that would author the fix (`@spec-writer`, `@plan-writer`) are not part of the CEO-D-177 seat move recorded in the pm-notes. The human/PM decision is which of these applies: move those seats and cause one further specification-and-plan pass against the field table in finding 1, or descope the bridge's scheduler/queue and three-planning-phase claims to what the delivered model can prove.

## Next remediation target phases

1. specification: findings 1, 2 (the rule), 7, 8 (the AC clause), 11, 16.
2. test_planning: findings 2 (TC-WRITE-006 step 3), 9, 10, and the re-trace of every case the read model touches.
3. delivery_planning: findings 2 (phase 5 exit), 3, 4, 5, 6, 8 (phase 5 comment), 12, 13, 14, 15, 17.
