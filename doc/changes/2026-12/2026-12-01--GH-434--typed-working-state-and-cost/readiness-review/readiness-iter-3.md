# Readiness Review Iteration 3

Verdict: **READY**
Work Item: GH-434 — "Typed working state and cost (structured change artifacts, T1)"
Date: 2026-12-01
Pause Required: **no**

Artifacts reviewed: `chg-GH-434-spec.md` (v1.4), `chg-GH-434-test-plan.md` (v1.4), `chg-GH-434-plan.yaml` (v1.2), `chg-GH-434-pm-notes.yaml`, `readiness-review/readiness-iter-1.md`, `readiness-review/readiness-iter-2.md`, `doc/decisions/ODR-0002-*` (v1.3, DC-6), `doc/decisions/00-register.md`; source ticket GitHub issue 434 (milestone "M6: Efficient change delivery"); delivered tree at `571c9353c`.

## Facet Summary

- spec_completeness: **PASS**
- ac_quality: **PASS**
- plan_coverage: **PASS**
- test_traceability: **PASS**
- cross_artifact_consistency: **PASS**
- decision_capture: **PASS**
- system_spec_consistency: **PASS**
- plan_doc_update_coverage: **PASS**
- plan_code_area_coverage: **PASS**
- dod_defined: **PASS**

Counts: **0 critical, 0 major, 0 minor, 0 blocking** — two non-gating bookkeeping observations and one non-gating nit, recorded below and deliberately not counted as findings (reasoning in "What remains, and why it does not gate").

## Iteration-2 finding adjudication (1–8)

| # | Iter-2 severity | Status | Evidence that now satisfies it |
|---|---|---|---|
| 1 | major | **closed** | Plan phase 10 owns `tests/checks/doc-conformance.test.ts` and specifies a per-change index block: a new exported predicate in the suite's own injected-read idiom, asserting per declared page exactly one `doc/00-index.md` row, a resolving link, and a row that names the feature, plus the complement (no dropped row), with **four** named mutants (row removed, row duplicated, unresolved link, row text not naming the feature) and an explicit "no skip, no conditional, no `if (exists)` form". The plan's claim that this is the suite's existing shape is verified: `doc-conformance.test.ts` already exports `pageClaimViolations`, `gh350Phase1Violations`, `gh350Phase4Violations`, `gh350Phase6Violations`, `gh350Phase7Violations` and `identityRowViolations`, each with a paired "…each fail by name" mutant test. Phase 10's verify runs the suite, and the phase's exit criteria require the four controls to fail by name. Test plan v1.4 states the same execution location and file, and TC-SURF-004's §7 row and §5.2 note both name plan phase 10. |
| 2 | minor | **closed** | Phase 4's verify line now executes all 17 `PINNING_FILES` suites plus `provider-mounting`, `install-migration-retirement` and `install-conformance-mutants`. I matched the plan against `tests/fixtures/metrics/mounting.ts` programmatically: 17/17 are in phase 4's scope **and** in its verify line; the two fixture modules (`metrics/mounting.ts`, `supervise/mounting.ts`) are declared in scope and correctly not executed. |
| 3 | minor | **closed** | Spec §18 gains a "Documentation registration ordering" bullet: the doc-syncer authors the three pages in the working tree and does not commit them alone; the registration step adds the registry entries and index rows; the commit that carries the pages carries them; it lands before `phase complete system_spec_update`; the registration step writes no page body; `doc/00-index.md` and every corpus-baseline document take rows only and no registry entry. §19 repeats it, phase 10's "ORDERING, STATED" block states the three consequences, phase 9's handoff repeats it where `@pm` reads it, and phase 10's exit criteria require the six paths in one commit before the phase-complete record. The intermediate red-window claim is now explicitly "carries no commit and no gate". |
| 4 | minor | **closed** | `tests/fixtures/capsule/shapes` is in phase 4's `folders`, with the five shapes named in TC-STATE-009. |
| 5 | minor | **closed** | Spec F-9, DEC-10, §19 and the §13 dependency row now state the true mechanism — `INS`'s only strict-prefix partner `I` and its only equal-length Hamming-1 neighbour `INV` are `grandfathered` entries outside the `rules.r5` rows the check compares — with the no-edit conclusion kept and ODR-0002 cited at v1.3. ODR-0002 v1.3 DC-6 carries the same corrected sentence plus the empirical verification. I reproduced the mechanism myself: `checkR5` iterates `register.rows` only, and the delivered lint prints `26 rows, 33 grandfathered, 25 exemptions, 0 findings`, so adding the row and removing the exemption gives exactly DC-6's recorded `27 rows, 33 grandfathered, 24 exemptions, 0 findings`. |
| 6 | minor | **closed** | Inventory (c) now splits the file's three movements: TC-IDREG-034's `not-adopted` set loses `INS` (verified: the delivered assertion is the exact nine-entry list at `id-prefix-register.test.ts:690-693`), `register.rows` moves 26 → 27, and `register.baseline` stays 26 (both delivered pins named, at `:126` and `:222`/`:531`), with the R5 baseline-length reasoning attached. No other count pin exists on that file (checked for `exemptions.length` and for a pinned OK line: none). |
| 7 | minor | **closed** | Inventory (d) and phase 4 now state the five-member tail — delivered `at(-1)..at(-5)` is `sync`/`push`/`provider`/`loop`/`install`; after the insertion it is `sync`/`decisions`/`state`/`push`/`provider` — with the failure names re-based and `count 33 != 34` on a removal control. Verified against the delivered `familyViolations` (`install-conformance-mutants.test.ts:43-53`), and it matches test plan v1.4's wording. |
| 8 | nit | **closed** | Inventory (h) states the milestone-page rule once and applies both halves: a NEW family documents itself in its own root with the exited-milestone page byte-unchanged; an EXISTING family's page is edited in place because `pageFor` and `reference-page-parity` read it. Phase 4 cites (h) and adds the M6 `state.md` supersession line anchored to the M1 page's now-false present tense; phase 5 cites (h) explicitly as "the rule applied, not an exception to it". |

No iteration-2 finding is persistent.

## Ownership ledger verification

Parsed from the plan's OWNERSHIP LEDGER block:

- **48 ACs**, each named by exactly one phase: `1/2/11/14/10/6/1/3/0/0` = 48, no duplicates, set-equal to spec v1.4's 48 AC rows.
- **59 TCs**, each owned by exactly one phase: `2/2/12/15/14/8/3/3/0/0` = 59, no duplicates, set-equal to test plan v1.4's 59 scenario rows.
- **Phase 9** owns `AC 0 / TC 0`; **phase 10** owns `AC 0 / TC 0`. Phase 10 *executes* TC-SURF-004's substantive half (its steps 2, 4 and 5) while ownership stays phase 8's — the same declared split as TC-STATE-024 (owned by phase 2, second half completed in phase 4), and both are stated in the plan rather than implied.

## Probes on the remediation's own new content

- **Phase 10's scope and the "same commit as the pages" ordering.** Consistent and now satisfiable: six paths in scope (the registry, the three pages, the index, the one suite), matching "the six paths" in the header; the doc-syncer's non-commit and the phase-10 edit-set are both stated; the intermediate state is declared gate-free *and* commit-free, so no committed tree is red in either direction. The two ordering statements that still read "after the lifecycle `system_spec_update`" and "post-doc-sync" are the retained v1.1 history block and the "withdrawn deviation" block, both accurate about what v1.1 did and what "post-doc-sync" means (after the authoring); the operative sections are unambiguous about "before `phase complete system_spec_update`".
- **Are the doc-conformance mutants non-vacuous?** Yes, on the suite's own precedent: each existing per-change block pairs a positive assertion with a "reintroduced … fails by name" mutant, and the four new controls cover omission, duplication, a dangling link and a mislabelled row — the four ways an index row can be wrong. The predicate is declared per declared page rather than as an absolute row count, so the next feature page does not break it, and the "no skip, no conditional" clause closes the vacuous-pass route that escalation trigger 6 names.
- **Is every phase-4 pin executed rather than named?** Yes: 17/17 pinning suites plus the two meta-pins, the exact-length site and the mutants copy are in one verify line (matched programmatically); the two fixture modules are data and correctly excluded.
- **The register row/baseline pin split.** Correct and complete: `rows` 26 → 27, `baseline` stays 26, the R5 baseline's own length pins stay 26, the `not-adopted` set moves, and no third count pin exists. Independently reproduced by running the lint.
- **The five-deep tail.** `provider` 30th, `push` 31st, `state` 32nd, `decisions` 33rd, `sync` 34th is arithmetically consistent with `install` seventh-from-last, `loop` sixth-from-last and `metrics` at index 23; `sync` stays last as `familyViolations` requires; and the plan, the test plan and the two meta-pin target strings now agree.
- **The M1 rule between phases 4 and 5.** One rule, stated once in inventory (h), applied two ways (new family → own root; existing family → in place) and cited by both phases, including `blockers`, `lint` and `spend`. No residual inconsistency.

Also checked and found clean: the 18 shared files the plan declares match my own multi-phase computation exactly (18 of 220 unique declared files, each phase list identical), and `doc-conformance.test.ts` is correctly recorded at `[1, 4, 8, 10]`; the plan declares 258 file entries across 10 phases and 8 folders, and no new file pulls in an undeclared inventory (`tests/structure/inventory.json` covers `packages/*/src` only, so the new fixture folder needs no entry); `doc/00-index.md`, `doc/quality/test-specs/test-spec-loop-supervision.md` and `cli-command-registry.md` are corpus-baseline documents, so phase 4 edits them without a registry entry and phase 10 registers only the three new pages; the spec, plan and test plan all reference ODR-0002 at v1.3 with the corrected basis, and DC-6's status remains `Proposed` with the owner acceptance recorded as one act with DEC-10.

## What remains, and why it does not gate

Three items remain. None changes a requirement, an acceptance criterion, a test case, a phase, a declared file, an assertion or an ordering; all three are remediable inside the lifecycle without reopening an artifact-creation phase. I considered returning `NOT_READY` for the first two and did not, because neither would reduce delivery risk and each would spend one of the three permitted iterations on a status field.

1. **Advisory — test plan §2 cites ODR-0002 at v1.2** while the governing version is v1.3 (the record's substance is unchanged; v1.3 corrected one factual sentence). The spec, the plan and the test plan's own §7 all work from DC-6 as it stands, so the citation does not mislead about the decision; it should be moved to v1.3 the next time the test plan is touched.
2. **Advisory — test plan §8.3 still records OQ-6 as "Open — delivery_planning handoff"** although its own recorded close condition ("closes on the plan revision that names the suite") is met by plan v1.2's phase-10 scope. The plan states the closure; the test plan's status field lags. This is bookkeeping with a named owner and a stated close condition, and the flip is a one-line edit available in `review_fix`; it does not affect what delivery executes. The PM's note that OQ-6 is "now satisfied" is accurate in substance but the artifact has not caught up.
3. **Nit — the single commit has a requirement but no named actor.** Phase 10 requires the pages, the registry entries, the index rows and the suite block to be one commit landing before `phase complete system_spec_update`, and instructs `@doc-syncer` not to commit the pages alone, but does not name the step that makes the commit (the doc-syncer staging the six paths after phase 10's edit-set, or phase 10 committing). Phase 10's own exit criterion makes a two-commit outcome detectable, so this is an operational edge rather than a scope gap.

No owner input is required for any of the three. There is no pause flag: nothing here is a `needs_human_input` decision — the only live question in the artifacts (OQ-1, the `runId` identity) carries a recorded default under decision 62 and is measured over the first ten changes after merge, and DC-6's acceptance is recorded as one owner act with DEC-10.

## Gate result

All ten facets pass; no facet carries a blocking finding; no pause flag exists. **Delivery is unblocked.** The next lifecycle act is `delivery`, executing plan v1.2's fourteen escalation triggers as the guard rails and phase 4's 17-suite pin line as the first identity boundary.
