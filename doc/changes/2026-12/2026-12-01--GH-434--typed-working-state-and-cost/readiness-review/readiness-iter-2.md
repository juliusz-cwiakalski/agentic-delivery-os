# Readiness Review Iteration 2

Verdict: **NOT_READY**
Work Item: GH-434 — "Typed working state and cost (structured change artifacts, T1)"
Date: 2026-12-01
Pause Required: **no**

Artifacts reviewed: `chg-GH-434-spec.md` (v1.3, `c6e01cb87`), `chg-GH-434-test-plan.md` (v1.3, `7da2697c2`), `chg-GH-434-plan.yaml` (v1.1, `f27e3229b`), `chg-GH-434-pm-notes.yaml`, `readiness-review/readiness-iter-1.md`, `doc/decisions/ODR-0002-*` (v1.2, DC-6), `doc/decisions/00-register.md`; source ticket GitHub issue 434; delivered tree at `571c9353c`.

## Facet Summary

- spec_completeness: **FAIL** (minor only)
- ac_quality: **PASS**
- plan_coverage: **FAIL** (minor + nit only)
- test_traceability: **FAIL**
- cross_artifact_consistency: **FAIL** (minor only)
- decision_capture: **PASS**
- system_spec_consistency: **FAIL** (minor only)
- plan_doc_update_coverage: **FAIL** (nit only)
- plan_code_area_coverage: **FAIL** (minor only)
- dod_defined: **PASS**

Counts: **0 critical, 1 major, 6 minor, 1 nit** — 1 blocking finding.

The remediation is substantial and largely correct: all three criticals of iteration 1 are genuinely closed, with the mechanisms verified against the delivered code rather than accepted on description (see the adjudication table for the evidence per finding). The single blocking item is a residue of iteration 1's finding 3 one level down: the *registration* obligation moved to the appended phase 10, but the *assertion* of the index half did not, and no phase is permitted to author it.

## Iteration-1 finding adjudication (1–15)

| # | Iter-1 severity | Status | Evidence that now satisfies it |
|---|---|---|---|
| 1 | critical | **closed** | `packages/cli/src/production.ts` is in phase 4's scope and phase 5's; header inventory (d) names it as the composer; the shared-files list records `[4, 5]`; phase 4's exit criteria require the two families "mounted by the production composer (an uncomposed prompt-required name throws)". Verified against the tree: `blockers:`/`spend:` are mounted in the `ConfigProgramOptions` object (`production.ts` ~7240/7265) and `selectPromptRequiredProgram` throws for an uncomposed name (`entrypoint.ts:273-276`). |
| 2 | critical | **closed** | Inventory (d) declares the count 32 → 34, `sync` last, `state` 32nd, `decisions` 33rd, `provider` 30th, `push` 31st, `install` seventh-from-last, `loop` sixth-from-last, plus a discovery grep. I checked all 17 `PINNING_FILES` members named in `tests/fixtures/metrics/mounting.ts` against phase 4's scope — all 17 present — together with the two fixture chains, `provider-mounting`'s source-text meta-pin, the exact-length site, the mutants copy, and the nine doc pages (`feature-install-lifecycle`, `feature-metrics`, `feature-board`, `feature-cli-entrypoint`, `feature-agents-and-commands`, `feature-provider-engine`, `test-spec-loop-supervision`, `cli-command-registry`, `doc/00-index.md`). Arithmetic re-derived independently: 28th of 34 is seventh-from-last; `metrics` stays index 23. Residual: the pin suites are edited but almost none are executed at the boundary (finding 2 below). |
| 3 | critical | **closed** | Phase 8 now explicitly does not touch the registry ("NOT edited here", with the two failure modes of `forbidden-literals.ts` stated); phase 10 is the appended post-`system_spec_update` registration step with the three exact page paths and `doc/00-index.md`, and both check directions named. Verified: `doc/00-index.md` is a corpus-baseline doc (so it must not be registered, and the plan says exactly that), and the three pages do not exist yet. Residual: the "same commit" wording and spec §18's "in the same phase" (finding 3 below). |
| 4 | major | **closed** | `packages/testkit/src/conformance/capsule.ts` and `tests/structure/conformance-coverage.test.ts` are phase 1's; inventory (b) states the bijection and requires one declared writer identity and one named producer per new kind; phase 1's exit criterion requires "13 for 13"; both suites are in phase 1's verify line. Verified against `tests/conformance/capsule-events.test.ts:13-14` and `tests/structure/conformance-coverage.test.ts:850-855`. |
| 5 | major | **closed** | `feature-ceremony-runner.md` and `feature-install-lifecycle.md` are phase 1's; inventory (a) names all four stale sites and states that `doc-conformance`'s required phrases move to 185 in the same commit; the exit criterion requires that "no page states 177 as a current total". Verified the four sites still exist exactly as described. |
| 6 | major | **closed** | Spec v1.3 F-6 + DEC-17 + AC-F6-1; plan phase 1 declares the `change-register-grammar` contract value in `contracts/change.ts`, phase 2 is total over the injected value and performs no I/O, phase 4 maps the loader's row facts at the CLI edge, inventory (g) states the structural proof (a scan, not a grep in prose), and phase 2's exit criteria assert "the domain module imports no filesystem, path or YAML module and no `scripts/**` module". |
| 7 | major | **closed** | Spec F-7/F-8 + DM-6/DM-7 + AC-F8-1 and its note: the `runId` attribution is authoritative for the phase cost, gate cost and four figures, the embedded `report` stays byte-identical and is not authoritative, and a disagreement is disclosed as `attributionDivergence`. Plan phase 5 declares the precedence, the section, and the three delivered suites re-run **unmodified**; test plan TC-SPEND-008 owns both halves; OQ-5 closed. |
| 8 | major | **closed** | Spec F-10 (a)(b)(c) + AC-F2-3 + AC-F10-3; plan phase 4 ("an empty capsule is completed by the runtime appending `capsule.opened` first, the change lock precedes the per-capsule append lock, and a capsule refusal refuses the whole typed write with zero bytes"); test plan TC-STATE-009 steps 11–14. Verified against the delivered runtime: empty-capsule completion with `request.writer` and the opening event key (`packages/adapters/src/file/capsule.ts:262-284`), duplicate `eventKey` → `appended: false, reason: "duplicate"` (`:251-258`), `capsule.post-close`, and a busy append lock → retryable `state.lock.busy` (`:235`), matching `feature-capsule.md:120`. Residual: TC-STATE-009's fixture directory is undeclared (finding 4 below). |
| 9 | major | **closed** | Spec F-4 (step 11) + F-5 + AC-F4-1 + AC-F5-3 + §13 + §16; plan phase 3 declares `contracts/commit.ts`, `domain/commit-message.ts`, `commit-act.ts`, `commit-staging.ts` with 12 pin suites, inventory (f) states the trailer lines ride in the `body`, and a new escalation trigger forbids any other commit route. Phase 4 routes the commands through the transaction, not the primitive directly. |
| 10 | major | **closed** | `tests/structure/lint-surface.test.ts` is phase 4's, described with the exact delivered pins: the `["--pm-notes","--registry"]` flag array, the documented code rows, `PM_NOTES_LINT_CODES` order, `positionals {max: 2}`, and the widened selection rule `pmNotesSelected = flags["--pm-notes"] === true \|\| !(registrySelected \|\| openItemsSelected)`. The four `pm-notes-lint*` suites join it. Verified the delivered pins are exactly those (`lint-surface.test.ts:139, 153`). |
| 11 | minor | **closed** | The header now names eighteen shared files with their phases and bounds the generic rule to the six barrel/inventory/allowlist paths. My own multi-phase computation over phase 1.1's scope reproduces the declared set (`spend.ts`, `edge.ts`, `production.ts`, `doc-conformance`, `id-prefix-register`, `capsule-imports`, the three barrels, the two inventories, the allowlist, `feature-install-lifecycle`, `feature-metrics`, `doc/00-index`, the two behaviour files, the registry). |
| 12 | minor | **closed** | Phase 5's verify line names `tests/golden/spend.test.ts`, `tests/behaviour/spend-grammar.test.ts` and `tests/behaviour/spend-phase-attribution.test.ts` and its exit criteria require them byte-unchanged; TC-SPEND-008 maps to all four files; TC-SURF-002 now carries the count-move file map; OQ-5 is closed. |
| 13 | minor | **closed** | ODR-0002 v1.2 adds DC-6: the promotion test is applied criterion by criterion (7 of 8, the block/authorize limb not required by the disjunction), the baseline log is the single allocator, the exemption-shadowing order is documented, the supersession carries its reason, and C-5 plus a falsified assumption are updated. Phase 1 carries the record citation and `doc/decisions/00-register.md`. Residual: one factual claim in DC-6 and spec §19 is wrong (finding 5 below). |
| 14 | nit | **closed** | The M6 page-root rationale is stated and is factually correct in every checkable part: `doc/planning/oss-tooling/milestones/m1/commands/state.md` exists (1 470 bytes), contains "No command surface is registered — the `state` family is not composed at the production entrypoint" and neither `--help` nor `--version`, and no `decisions.md` page exists under any milestone. Residual: the snapshot principle reads inconsistently against phase 5 (finding 8 below). |
| 15 | nit | **closed** | AC-F6-3 now declares the committed eleven-folder pin and that "adding a folder later is a reviewed data edit, and the substitution is declared rather than implied"; the plan and TC-BASE-001 state the same. |

No iteration-1 finding is persistent.

## Findings

### 1. [major] test_traceability / plan_coverage — AC-F11-4's index-row clause has no phase that may author its assertion

**Gap.** AC-F11-4 requires that "every new feature page has a `doc/00-index.md` row". The test plan makes that mechanical: TC-SURF-004 is `Automation Level: Automated`, targets "`tests/checks/doc-conformance.test.ts` (existing, add a per-change block)", asserts in step 2 that each new feature page has exactly one index row with a resolving link, mutates one in step 4, and concludes "A missing registration or index row is a failing assertion, not a review note". No phase can produce that block:
- the three pages (`feature-open-items-store.md`, `feature-change-write-transaction.md`, `feature-cost-join.md`) are authored by `@doc-syncer` in the lifecycle `system_spec_update`, i.e. **after** phase 8, so a block asserting their index rows cannot land in phase 8 (it would fail on absent pages, and a conditional/skipped form is the vacuous case escalation trigger 6 forbids);
- phase 4's `doc-conformance` edit is scoped to the prompt-required family phrases, and phase 1's to the error-table arithmetic;
- phase 10, which does own the rows, has `scripts/checks/forbidden-literals.registry.json`, the three pages and `doc/00-index.md` in scope and states in its own exit criteria that "this phase edits `registry.json` and `doc/00-index.md` only … writes no page body, no source file and **no test**".

Phase 10's verify line runs `bun test tests/checks/doc-conformance.test.ts`, but that suite contains no rule that a new `doc/spec/features/` page appears in `doc/00-index.md` (I checked: its `doc/00-index.md` references are per-page phrase rows for named pages, never a completeness rule, and no other suite asserts it). So the index half of AC-F11-4 is review-only while three artifacts describe it as automated.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Add `tests/checks/doc-conformance.test.ts` to phase 10's scope with the three-page index block (the suite's existing injected-`pageText` mutant pattern at `gh350Phase1Violations` supports the negative control), and soften phase 10's "edits registry and index only" sentence to name that one suite. The alternative — leaving it review-only — belongs in `test_planning`: TC-SURF-004's index half must then be marked manual and AC-F11-4's automation claim withdrawn.

### 2. [minor] plan_code_area_coverage — phase 4 edits 17 pin suites and executes 1 of them

**Gap.** All 17 `PINNING_FILES` members, the two fixture chains, the two meta-pins, the exact-length site and the mutants copy are in phase 4's scope, and phase 4's exit criterion asserts "every one of the 17 pinning files reads 34". The only mechanical proof at the boundary is `tests/structure/metrics-mounting.test.ts`'s text self-scan, which is the one pinning file in the verify lines; the other 16 suites — `entrypoint-bin`, `steer-mounting`, `board-mounting`, `events-production-composition`, `dispatch-attempts-composition`, `daemon-production-composition`, `repos-help`, `board-help`, `events-mount-help`, `ceremony-cli`, `supervision-mounting`, `install-conformance`, `install-family-surface`, `entrypoint-two-bins`, `loop-production-composition`, `loop-production-session` — are edited and never run. The self-scan checks `toHaveLength(34)` text and forbids `toHaveLength(23..32)`; it cannot see a stale `at(-N)` tail assertion, which is exactly what these suites carry.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Add `bun test tests/structure/metrics-mounting.test.ts tests/structure/steer-mounting.test.ts …` (or simply `bun test tests/structure tests/behaviour`) as one more phase-4 verify line, so the exit criterion's "reads 34" is joined by "and its assertions pass".

### 3. [minor] spec_completeness — the "same commit" registration rule is unsatisfiable across the doc-sync boundary

**Gap.** Spec §18 still says a new doc "is registered in `forbidden-literals.registry.json` **in the same phase**", and plan phase 10 says "the entry and the page must land in the same commit, and the commit must follow the doc-sync's". Both are impossible for a page the doc-syncer commits first: the page lands in the `system_spec_update` commit, the entry in phase 10's. The mechanism still terminates green (no gate runs in the window), but the window exists and is nowhere declared: between the doc-sync's commit and phase 10's, `bun run scripts/checks/forbidden-literals.ts` reports "unregistered user-facing doc absent at corpusBaseline" for all three pages.
**Suggested remediation target phase:** specification
**Suggested fix.** Restate the rule as "the entry lands in the first commit after the page exists — the doc-sync's own commit or the registration step immediately after it", and add one sentence to phase 10 stating that the intermediate commit carries the three pages unregistered by construction and that no gate runs there.

### 4. [minor] plan_code_area_coverage — `tests/fixtures/capsule/shapes/` is undeclared

**Gap.** TC-STATE-009 (§7 map and its preconditions) composes the case over `tests/fixtures/capsule/shapes/` — healthy, empty, torn tail, damaged, duplicate-key tail. That directory does not exist (`tests/fixtures/capsule/` holds `harness.ts`, `mutants.ts`, `producer.ts`, `promotion.ts`), and phase 4 declares no folders at all while the plan's declaration discipline requires every phase to list every file *or folder* it edits.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Add `tests/fixtures/capsule/shapes` to phase 4's `folders`, or state that the shapes are built in a temporary directory by the case (in which case the test plan's path should say so).

### 5. [minor] system_spec_consistency — the "no R5 neighbour" basis is false as stated

**Gap.** Spec §19 and ODR-0002 DC-6 both justify the unchanged pair test with "`INS` has no strict-prefix partner and no equal-length Hamming-1 neighbour". In the delivered register `INS` has both: `I` is a strict-prefix partner and `INV` is equal-length at Hamming distance 1 — both declared as `grandfathered` rows. The conclusion holds, but only because `checkR5` iterates `register.rows` and `grandfathered` is a separate list (`scripts/checks/id-prefix-register.ts:246-268`; `id-prefix-register.yaml` `grandfathered` includes `I` and `INV`). As written the claim would mislead a later hardening that extends the pair test to grandfathered rows, where `INS` would collide with both.
**Suggested remediation target phase:** specification
**Suggested fix.** State the true basis in §19 (and have `@decision-advisor` correct the same sentence in DC-6): the pair test compares `rows` only, and `I`/`INV` are `grandfathered` entries outside it.

### 6. [minor] plan_code_area_coverage — the register's row-count pin is not named

**Gap.** Phase 1's inventory (c) describes the register suite's change as TC-IDREG-034's `not-adopted` set plus a new `INS` row assertion. The same file also pins the active row count — `expect(register.rows).toHaveLength(26)` (`tests/checks/id-prefix-register.test.ts:126`) — which becomes 27. The file is in scope and its suite is in phase 1's verify line, so this cannot pass unnoticed; the inventory's claim that "all sites are phase 1's" is nevertheless incomplete on a count the plan states precisely everywhere else (177 → 185, 32 → 34).
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Name the 26 → 27 row-count pin in inventory (c) alongside the `not-adopted` set change.

### 7. [minor] cross_artifact_consistency — the mutants tail is described as four-deep, the code pins five

**Gap.** Inventory (d) says `tests/checks/install-conformance-mutants.test.ts`'s local `familyViolations` copy "pins the count, the four-deep tail and the `count 31 != 32` removal controls". The delivered copy pins a five-member tail — `at(-1)` sync, `at(-2)` push, `at(-3)` provider, `at(-4)` loop, `at(-5)` install — with a named failure per member (`install-conformance-mutants.test.ts:43-53`). After the insertion the five become `sync`/`decisions`/`state`/`push`/`provider`, which is exactly what test plan v1.3's TC-SURF-002 change note states ("the new five-name tail (`sync`/`decisions`/`state`/`push`/`provider` at `at(-1)..at(-5)`)"). The plan and the test plan therefore describe the same file's target differently.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Correct inventory (d) to the five-member tail and the new member order, matching the test plan.

### 8. [nit] plan_doc_update_coverage — the M1-snapshot rule reads inconsistently across two phases

**Gap.** Phase 4 keeps `m1/commands/state.md` byte-unchanged because "the M1 pack is the exited-milestone snapshot", and routes the new family to an M6 page. Phase 5 adds a `spend change` section to `m1/commands/spend.md` — the same M1 pack. The distinguishing rule (a *new family* gets its own root; an *existing family's* page is edited in place because `pageFor` and `reference-page-parity` read it) is implied but never stated, so the two phases read as inconsistent policy. Related and unstated: after this change the byte-unchanged M1 page still reads "the `state` family is not composed at the production entrypoint", which becomes false in the present tense, with the correction living only on the M6 page (a forward link the frozen page cannot carry).
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Add the distinguishing rule as one sentence in phase 4's page-root paragraph, and require the M6 `state.md` to carry the supersession line naming the M1 page (phase 4's exit criterion already asks for it — anchor it to the false present-tense sentence so a reader who lands on the M1 page last is not misled).

## Ownership ledger verification

Parsed from the plan's OWNERSHIP LEDGER block (independent of the per-phase comment prose):

- **48 ACs**, each named by exactly one phase: `1/2/11/14/10/6/1/3/0/0` = 48. No duplicates. Set-equal to the 48 AC rows in spec v1.3.
- **59 TCs**, each owned by exactly one phase: `2/2/12/15/14/8/3/3/0/0` = 59. No duplicates. Set-equal to the 59 scenario rows in test plan v1.3.
- **Phase 9** owns `AC 0 / TC 0`; **phase 10** owns `AC 0 / TC 0`. Neither claims a criterion, and phase 10 is outside the totals by design, with AC-F11-4 staying phase 8's.

The ledger arithmetic and the per-phase lists agree with each other; the additions since v1.0 are confined to prose, the two new escalation triggers and the phase-10 note.

## Probes on the remediation's own new surfaces

- **Phase 10 registration.** Correct in mechanism and in the two check directions; the three declared paths do not exist yet (so they must be registered) and `doc/00-index.md` is a corpus-baseline doc (so it must not be). The three names match phase 8's handoff, phase 9's declaration and spec §16's three areas. Gap: finding 1 (assertion) and finding 3 (wording/window).
- **34-family count and the 5-deep tail.** `provider` 30th, `push` 31st, `state` 32nd, `decisions` 33rd, `sync` 34th is arithmetically consistent with `install` seventh-from-last, `loop` sixth-from-last and `metrics` at index 23; and it keeps `sync` last, which `familyViolations` requires. Consistent across plan, test plan and the two meta-pin target strings. Gap: finding 7 (the mutants copy described as four-deep).
- **`change-register-grammar` seam.** Declared once in the contracts tier, injected, one parse, no `packages/**` → `scripts/**` import, proven by a scan rather than prose. No second parse and no boundary violation. Clean.
- **Commit-primitive routing and the trailers.** One declared route, the trailer lines ride in the `body` the delivered contract already provides, the four primitive modules plus twelve pin suites are scoped, and a new escalation trigger names any other route. Verified the delivered message contract carries `subject` + optional `body` (`commit-message.ts:38-48`) and that `stripInventedRefs` runs on the body, so a trailer line survives. Clean.
- **`attributionDivergence` precedence.** Authoritative `runId` attribution, byte-identical non-authoritative `report`, explicit divergence section with per-phase delta and counts, three delivered suites re-run unmodified, and a test-plan case that owns both halves. Clean.
- **Capsule append rules.** Empty capsule completed by the delivered runtime with the requesting writer, lock order change-then-capsule in the delivered producers' order, torn tail / damaged / post-close / duplicate-key all classified — and the duplicate-requested-key no-op is correctly distinguished from duplicate-event-key damage. Every one of those behaviours exists in the delivered runtime. Clean apart from finding 4 (fixture path).

Also checked and found clean: the `INS` adoption cannot trip R5 or R11 (an `exemptions` entry moves to `rows`; `I`/`INV` are `grandfathered` and outside `checkR5`'s iteration; the R5 baseline stays 26 and its length pins at lines 222 and 531 are unaffected); `doc/00-index.md` really does carry a family-count sentence (the "thirty-two-family prompt-required set with `sync` last" row), so phase 4's edit of it is real; `feature-board.md`, `test-spec-loop-supervision.md` and `cli-command-registry.md` really do carry the pinned family phrases; `tests/checks/forbidden-literals.test.ts` exists for phase 10's verify; the eight other `not-adopted` entries (`HYP`, `INVAR`, `JR`, `MILE`, `PRC`, `QUE`, `SPEC`, `UNK`) are exactly the ones the plan leaves untouched; the `test_planning` reopen left the tracked test plan byte-intact.

## Pause / decision routing

- `change`: findings 1–2, 4, 6–8 — settled by revising the plan.
- `system`: finding 5 — the correction of one sentence in ODR-0002 DC-6 belongs to `@decision-advisor`; the spec-side sentence to `@spec-writer`. No owner input is needed: the record is `Proposed` and DC-6's outcome is unchanged by the wording fix.
- `needs_human_input`: none. **Pause Required: no.**

Note on the remediation brief: it states that `doc/decisions/00-register.md` was changed in the tree ("the `MET-` allocator line gains `INS-`"). It has not been — line 32 still reads "(per-type decision ranges, `MET-` allocator)" and the file's last commit on this branch is GH-408's. This is not an artifact defect: plan phase 1 declares the edit and its exit criterion requires `+ INS-`, so it is correctly a delivery action rather than a planning one. Recorded so the claim is not carried forward as done.

## Note for iteration 3

Iteration 3 must mark findings 1–8 as closed or persistent. Finding 1 is the only block, and its cheapest resolution is one scope entry plus one sentence in phase 10; findings 2–8 are single-line corrections to inventories and one spec sentence. Nothing here reopens a requirement: the three artifacts' requirement set, the 48 ACs, the 59 cases and the phase order are unchanged and correct.
