# Readiness Review Iteration 1

Verdict: **NOT_READY**
Work Item: GH-434 — "Typed working state and cost (structured change artifacts, T1)"
Date: 2026-12-01
Pause Required: **no**

Artifacts reviewed: `chg-GH-434-spec.md` (v1.2), `chg-GH-434-test-plan.md` (v1.1), `chg-GH-434-plan.yaml` (v1.0), `chg-GH-434-pm-notes.yaml`; source ticket GitHub issue 434 (milestone "M6: Efficient change delivery"); design pack `doc/planning/concepts/structured-change-artifacts/`; delivered tree at `571c9353c` (`origin/main-tools`, base of this branch).

## Facet Summary

- spec_completeness: **FAIL**
- ac_quality: **PASS**
- plan_coverage: **FAIL**
- test_traceability: **FAIL**
- cross_artifact_consistency: **FAIL**
- decision_capture: **FAIL** (minor findings only)
- system_spec_consistency: **FAIL**
- plan_doc_update_coverage: **FAIL**
- plan_code_area_coverage: **FAIL**
- dod_defined: **PASS**

Counts: **3 critical, 7 major, 3 minor, 2 nit** — 10 blocking findings.

What is genuinely strong, and was verified rather than assumed: ticket → spec → test-plan → plan requirement coverage is complete (all 48 ACs and all 59 TCs are named by exactly one phase, totals 1/2/11/14/10/6/1/3 and 2/2/12/15/14/8/3/3 both check out); every AC carries at least one TC and every NFR/DM/EVT/RSK has a guard; the error-table arithmetic the plan states (177→185, 176→184, allowlist 76, `+143`→`+151`) matches the delivered `error-table-sync.test.ts`, `error-table.test.ts`, `doc-conformance.test.ts`, `feature-result-contract.md` and `feature-metrics.md`; the `INS` promotion is lint-safe (it is an `exemptions` entry, `INV` is `grandfathered`, and `checkR5` iterates `rows` only, so no R5 collision and no rule weakening is needed); the measurement log really carries four `MET-` rows; telemetry records really carry `runId`. The plan's six declared deviations were each judged on merit (see "Deviation adjudication").

---

## Findings

### 1. [critical] plan_code_area_coverage — `chg-GH-434-plan.yaml` phases 1–9, `scope.files` (all)

**Gap.** `packages/cli/src/production.ts` is the production composer and is in **no** phase's scope. It is where every family is registered today — `blockers: { store, clock, newFenceToken }` and `spend: { store, localContext }` (file lines ~7240 and ~7265), inside the 7 595-line `configured: ConfigProgramOptions` object. The CLI registration seam the plan does name (`entrypoint.ts`, `commands/index.ts`, `edge.ts`) is not where a family is mounted. `selectPromptRequiredProgram` throws `prompt-required command "<name>" is not composed` for any missing name (`packages/cli/src/entrypoint.ts:273-276`), so without `production.ts` in scope the two new families are either unreachable or phase 4's exit criteria ("`pnpm check:help` with the two new families in the inventory and a page each", "every verify line exits 0") cannot be met. `packages/cli/src/production.ts` also holds the `ConfigProgramOptions` type, so registering a change arm and a new runtime may be a type edit too.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Add `packages/cli/src/production.ts` to phase 4 (and re-declare it in phase 5 if the landed `spend change` read needs a seam there), and add the composer to the pinned-surface inventory (d).

### 2. [critical] plan_code_area_coverage — `chg-GH-434-plan.yaml` phase 4 scope + header inventory (d)

**Gap.** Adding `state` and `decisions` to `PROMPT_REQUIRED_COMMANDS` moves the prompt-required family count from 32 to 34, and `sync` must stay last (`familyViolations` asserts "tail is not sync", `tests/checks/install-conformance-mutants.test.ts:89-94`), so the two families insert *before* `sync` and every tail index shifts. That count and tail are pinned well beyond the help surfaces phase 4 lists. Verified pins:
- `tests/fixtures/metrics/mounting.ts` — `MOUNTED_FAMILIES` chain and the 17-entry `PINNING_FILES` list (lines 39-79);
- `PINNING_FILES` members: `steer-mounting`, `board-mounting`, `events-production-composition`, `dispatch-attempts-composition`, `daemon-production-composition`, `repos-help`, `board-help`, `events-mount-help`, `ceremony-cli`, `metrics-mounting`, `supervision-mounting`, `install-conformance`, `install-family-surface`, `loop-production-composition`, `loop-production-session`, `entrypoint-bin`, `entrypoint-two-bins`;
- `tests/structure/metrics-mounting.test.ts:68-95` — the self-scanning meta-pin "every pinning file reads 32 and no stale 23 to 31 survives", i.e. **all 17 files fail together** unless all are moved;
- `tests/structure/provider-mounting.test.ts:172-190` — asserts other files' *source text* contains "install fifth-from-last among 32 families", "metrics mounts at 23 of 32", `at(-1)).toBe("sync")`;
- `tests/checks/install-migration-retirement.test.ts:138` — `toHaveLength(32)`;
- `tests/fixtures/supervise/mounting.ts:40` — "the thirty-second and last".

Phase 4's scope names exactly 2 of the 17 pinning files (`entrypoint-bin.test.ts`, `entrypoint-two-bins.test.ts`) and no `tests/fixtures/metrics/mounting.ts`. The plan's own escalation trigger 10 ("A pinned identity is left half-moved at a phase boundary … stop and report") guarantees the lane stalls at the first phase-4 verify. Header inventory (d) claims these are "the sites, all in phase 4" — that claim is false.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Add the fixture chain and all 17 pinning files to phase 4's scope, and add a "prompt-required family count and tail position" entry to the pinned-surface inventory, with the new count (34, `sync` last, `state`/`decisions` before the tail) stated once.

### 3. [critical] cross_artifact_consistency — `chg-GH-434-plan.yaml` phase 8 (`scripts/checks/forbidden-literals.registry.json`) vs `scripts/checks/forbidden-literals.ts:996-1001`

**Gap.** Phase 8 declares and registers "the current-truth feature pages authored by `@doc-syncer` in lifecycle phase 7" — pages that do not exist when phase 8 runs. The check fails closed in exactly that direction: `for (const entry of registry.registered) if (!presentSet.has(entry)) failures.push("registered doc is missing from the tree: …")`. Phase 8's own verify line `bun run scripts/checks/forbidden-literals.ts` therefore exits non-zero by construction; the plan even states the correct rule two sentences earlier ("an entry is added in the same commit that creates its page") and then proposes to violate it. The converse is also unowned: at the moment `@doc-syncer` creates the three pages (lifecycle phase `system_spec_update`, after delivery), no plan phase exists to add their registry entries, and the plan declares no appended phase for it. AC-F11-4 is therefore satisfiable only by a phase the plan does not have.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Remove the three not-yet-existing pages from phase 8's registry edit (phase 8 registers only what it authors), and declare an explicit post-doc-sync registration obligation — either a phase-8 exit criterion that names the handoff and a declared appended registration phase, or a stated `system_spec_update` obligation with its own AC-F11-4 evidence.

### 4. [major] plan_code_area_coverage — phase 1 scope vs `packages/testkit/src/conformance/capsule.ts`

**Gap.** `CAPSULE_CONFORMANCE_REGISTRY` (testkit, 11 entries) is a **bijection** with `CAPSULE_EVENT_KINDS`, each entry requiring a writer from `CAPSULE_WRITERS` and a non-empty producer. Two suites assert it, and one of them (`tests/conformance/capsule-events.test.ts:13-14`) is in phase 1's scope: `expect(CAPSULE_CONFORMANCE_REGISTRY.length).toBe(CAPSULE_EVENT_KINDS.length)`, plus the same assertion in `tests/structure/conformance-coverage.test.ts:850-855`. Adding `change.classified` and `contract.written` to the vocabulary makes both red until the registry gains two entries with the new writer identity. Neither `packages/testkit/src/conformance/capsule.ts` nor `tests/structure/conformance-coverage.test.ts` is in any phase, and inventory (b) omits the testkit site.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Add both files to phase 1's scope and to inventory (b); state that the two new entries carry the single declared writer identity and one named producer each.

### 5. [major] plan_doc_update_coverage / system_spec_consistency — phase 1 vs `doc/spec/features/feature-ceremony-runner.md` and `feature-install-lifecycle.md`

**Gap.** The move from 177 to 185 leaves two pinned current-truth pages asserting the old count, and both are enforced by `tests/checks/doc-conformance.test.ts`'s `GH350_PHASE1_ROWS` required phrases (that suite *is* in phase 1's scope, so the rows must move to "185" — which then fails against pages that still say 177):
- `feature-ceremony-runner.md:341, 364, 392` — "two-way sync at 177 identities", "Delivered at 177 identities", "177 identities";
- `feature-install-lifecycle.md:267` — "the declared table total at 177 machine identities".

Phase 1 names only `feature-result-contract.md` and `feature-metrics.md`. Either the pages move (not in scope) or the required phrases are dropped (a pin deletion — escalation trigger 6/10).
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Add both pages to phase 1's scope and to inventory (a), or state why each page's count sentence is out of the arithmetic's blast radius.

### 6. [major] cross_artifact_consistency — `chg-GH-434-plan.yaml` phase 2 (`packages/core/src/domain/change-open-items.ts`)

**Gap.** Phase 2 says the new module takes "the identifier grammar from the delivered register loader (`scripts/checks/id-prefix/register-loader.ts`) — consumed, never copied, and no second register parse", while the same phase requires the module to be "pure and total over injected values (**no clock, no filesystem**, no network)". The loader performs I/O (`node:fs` `readFileSync`, `node:path`, `yaml`, a repo-relative `REGISTER_PATH`), so it cannot be consumed by a pure domain function; and `packages/core/tsconfig.json` sets `rootDir: "src"`, so a `scripts/**` import cannot compile. No `packages/**` file imports from `scripts/**` today. As written phase 2 is unimplementable, and the obvious alternative (re-deriving the register inside core) is the second parse that the plan's own escalation trigger 1 forbids. The artifacts never state where register facts enter the pure tier.
**Suggested remediation target phase:** specification
**Suggested fix.** State the seam: either a core contracts-tier declaration of the grammar shapes with the loader as its only reader (consumed by the CLI/check layer and injected into the domain as a value), or an explicitly bounded exception — and add the seam module to phase 2/3/4 scope.

### 7. [major] spec_completeness / cross_artifact_consistency — `chg-GH-434-spec.md` §5.1 F-7, F-8, DM-6, DM-7, AC-F8-1

**Gap.** `spend change` will carry **two different per-phase attributions of the same telemetry** with no stated precedence. The delivered fold attributes by capture-time timestamp — "Capture-time attribution (DM-2, PIN-4). A record stamp selects the phase of the earliest transition at or after the stamp" (`packages/core/src/domain/spend.ts:132-153`) — and AC-F8-1/NFR-14 freeze that report byte-identically as the payload's `report` member. The new additive phase cost is attributed by `runId` (F-7, DM-6 `phases[]`). For one change the two members can report different phase totals, and nothing says which is authoritative, whether they are comparable, or what the report states when they disagree. That undercuts G-4/NFR-7 ("0 fabricated values") and the DoD question "does the cost read correctly" — there is no single answer for a phase's cost.
**Suggested remediation target phase:** specification
**Suggested fix.** State the reconciliation in §5.1/§8.3: which attribution is authoritative for a phase figure, whether the embedded `report`'s phase dimension is declared non-comparable/superseded, and the verdict when the two disagree; add a matching TC.

### 8. [major] spec_completeness / test_traceability — `chg-GH-434-spec.md` AC-F2-3, F-10, §8.2 EVT-CHANGE-CLASSIFIED; `chg-GH-434-test-plan.md` TC-STATE-009

**Gap.** T1's owner-signature path appends `change.classified` **inside the write transaction**, but the delivered capsule rules are not reconciled: (a) a change with no `events.jsonl` — the normal state while the PM is working open items; this change's own folder has none — cannot receive the event without breaking the first-event `capsule.opened` rule; (b) the transaction already takes the per-change lock and would also take the delivered per-capsule append lock, and no lock ordering is stated (a `change.lock.busy`/deadlock surface that NFR-2 does not cover); (c) torn-tail refusal for this append path is unstated. No AC covers (a)–(c). TC-STATE-009's fixture *assumes* "a capsule holding its `capsule.opened` event" (test plan §5.2, line 493) and no case covers the absent-capsule or torn-tail path.
**Suggested remediation target phase:** specification
**Suggested fix.** State the rule for a missing capsule (create-with-`capsule.opened`, refuse, or defer the event), the lock order (and that it is the same order the `commit`/`phase` producers use), and the torn-tail outcome; add the two cases to TC-STATE-009.

### 9. [major] spec_completeness — `chg-GH-434-spec.md` F-4 step 11, AC-F4-1, AC-F5-3

**Gap.** Every typed write ends in "stage only the written files; **commit**", and a landed repair must commit with `Repaired-By`/`Repaired-File` — but no artifact says those commits route through the delivered `commit` primitive, and no phase names it. The primitive's message contract carries `subject` + `body` only, with no trailer concept (`packages/core/src/domain/commit-message.ts:38-48`), and the repository rule is that lifecycle commits route through the primitive. A `blockers add`/`state repair` that shells out to git would be a second commit path — the class of construct the plan's escalation trigger 7 and the repo conformance scans forbid — and the plan would not notice, because `packages/core/src/domain/commit-*.ts` appears in no phase.
**Suggested remediation target phase:** specification
**Suggested fix.** State that typed writes and repairs commit through the delivered `commit` primitive (naming its staging/safety rules), say how `Repaired-By`/`Repaired-File` are carried by that contract, and add the primitive to the declared scope if it must change.

### 10. [major] plan_code_area_coverage — phase 4 vs `tests/structure/lint-surface.test.ts`

**Gap.** The lint surface pin is an **exact array**: `expect(definition.flags).toEqual(["--pm-notes", "--registry"])` (`tests/structure/lint-surface.test.ts:139`), alongside a six-row documented-row list, `PM_NOTES_LINT_CODES` order and a `positionals` pin. Adding `--open-items` breaks it, and the file is in no phase. Header inventory (d) covers the help surfaces and the delivered-target paragraph but not this one exact-array pin, so phase 4 is red at its first verify.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Add `tests/structure/lint-surface.test.ts` to phase 4's scope, with the third target's flag, its refusal rows and its `positionals` behaviour stated; also check `tests/behaviour/pm-notes-lint*.test.ts` for the default-target rule (`pmNotesSelected = … || !registrySelected`).

### 11. [minor] plan_coverage — `chg-GH-434-plan.yaml` header, "SHARED FILES, DECLARED ONCE HERE"

**Gap.** The header declares that "Four files are edited by more than one phase" and names four. Fourteen files appear in more than one phase. The barrels/inventories are covered by a generic sentence; four are not covered at all: `packages/cli/src/edge.ts` [4,5], `tests/checks/doc-conformance.test.ts` [1,8], `tests/checks/id-prefix-register.test.ts` [1,6], `tests/structure/capsule-imports.test.ts` [1,7]. Each phase does list the file, so no edit is undeclared — the summary is simply inaccurate, which weakens the header's own completeness claim.
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** Extend the shared-file list to the four undeclared files and bound the generic sentence with the actual rule.

### 12. [minor] test_traceability — `chg-GH-434-test-plan.md` §7 (TC-SURF-002, TC-SPEND-008) and `chg-GH-434-plan.yaml` phase 5 verify lines

**Gap.** AC-F8-1's "the delivered `spend` output is byte-identical" is evidenced by `tests/golden/spend.test.ts` and `tests/behaviour/spend-grammar.test.ts` (which pins the flags array and the `spend --ref X extra` → `input.value.rejected` contract), and neither file appears in any phase or verify line — the plan cites three structure suites and four behaviour suites, and the test plan's TC-SPEND-008 maps only to `spend-change-live.test.ts`. Separately, TC-SURF-002 maps to `help-guide-coverage.test.ts` + `coverage.json` while the actual work also moves the 17 mounting pins (finding 2) and the family-count doc pages; no case owns that move.
**Suggested remediation target phase:** test_planning
**Suggested fix.** Add the spend golden and grammar suites to TC-SPEND-008's file map and to phase 5's verify lines; give TC-SURF-002 the family-count pin files and the tail-position assertions, with the new count as the asserted value.

### 13. [minor] decision_capture — `chg-GH-434-spec.md` DEC-10, §19; `doc/planning/concepts/id-prefix-register.yaml:152-155`

**Gap.** The register currently records `INS` as `not-adopted` with the reason "a design-named instrumentation-slice space the repository has not adopted; **NG-5 stands**". The change adopts it, records the choice as change-level DEC-10, and justifies it as "the catalogue already lists `INS-` as an available pattern" — but ODR-0002 (the governing record for the register and the project spaces) says "No other project space is pre-registered by this record; new spaces follow the catalog promotion test", and its §"Promotion test" lists criteria. Neither artifact states the promotion test's outcome, nor whether an ODR amendment/supersession accompanies the `NG-5` reversal. This is a system-level decision captured only in a change artifact.
**Suggested remediation target phase:** specification
**Suggested fix.** Record the promotion-test finding in the spec and route an ODR amendment (or a reasoned statement that none is needed) through `@decision-advisor`.

### 14. [nit] plan_doc_update_coverage — `chg-GH-434-plan.yaml` phase 4, new M6 page root

**Gap.** The two new pages land under `doc/planning/oss-tooling/milestones/m6/commands/`, a milestone directory that does not exist. `doc/planning/oss-tooling/milestones/README.md` declares the pack contents for "milestones with an operational CLI (M1 on)", and this change creates only a `commands/` subtree; it does not say whether the M6 pack is authored, whether a partial directory is acceptable (m5 is partial), or why the default M1 root must not serve them (the rule the delivered `feature-install-lifecycle.md` states).
**Suggested remediation target phase:** delivery_planning
**Suggested fix.** State the page-root choice and its rationale and, if the M6 pack is to be partial, say so explicitly.

### 15. [nit] test_traceability — AC-F6-3 vs `chg-GH-434-test-plan.md` TC-BASE-001

**Gap.** AC-F6-3 is written as "the ten most recent landed change folders **at the branch base**"; TC-BASE-001 pins eleven folders in `tests/fixtures/baseline-ten/folders.json`. The divergence is disclosed (§8.1: "pins the eleven folders in a committed fixture … Adding a folder later is a reviewed data edit") and the motivation is sound, but AC and case do not say the same thing.
**Suggested remediation target phase:** test_planning
**Suggested fix.** Add the pinned-fixture clause to the AC's parenthetical, or record the substitution in the spec's AC note as AC-F9-5's is recorded.

---

## Deviation adjudication (plan header, six declared deviations — judged on merit)

1. **Two test files appended by two phases.** Accepted. The append is named per phase (`open-items-store.test.ts` created in 2, appended in 4; `open-items-write-validation.test.ts` created in 2, appended in 3) and both files are declared in both phases' scope. No finding, beyond the summary inaccuracy of finding 11.
2. **Capsule envelope identity moved from §18 step 6 to phase 1.** Accepted and better than the spec's order. `CAPSULE_SCHEMA_ID` is asserted as an exact literal in `tests/structure/capsule-contract.test.ts:159`, and `CAPSULE_EVENT_KINDS.length` as `11` at line 160, so the identity cannot be half-moved across a phase boundary; and the transaction (phase 3) must emit the event, so the identity must precede it. The deviation is correct — but it does not reach the testkit bijection (finding 4), which is the missing half of the same argument.
3. **New command pages in phase 4 because `pnpm check:help` demands them.** Accepted. `pageFor` in `scripts/checks/help-guide-coverage.ts` has an M1 default plus one M4 branch, and `selectPromptRequiredProgram` throws on an uncomposed prompt-required name, so a page-less family fails at phase 4 by construction. The rationale is sound; its blast radius is not (findings 1, 2).
4. **AC-F9-5 as a post-merge observation.** Accepted. Spec §17.9's note declares it, the test plan keeps the in-change mechanics (closed status vocabulary, named basis, a row per folder) and records the count at DoD, and no acceptance is weakened. The ticket's Done-when bullet remains the forward-looking target.
5. **The error-table arithmetic is the plan's expectation, and the sync check's figures are authoritative.** Accepted. The measured numbers match the delivered tree exactly, and the escalation trigger is stated at the exact sites. This deviation is honest and correct.
6. **Forbidden-literals registration ordering.** **Rejected** — the ordering is right in principle and wrong in placement: phase 4 registering its own two pages is correct, while phase 8 registering three pages that do not yet exist makes its own verify line red (finding 3).

Also checked and found clean: the `INS` adoption does not trip R5 (`INS` is an `exemptions` row, `INV` is `grandfathered`, `checkR5` iterates `rows` only); the 26-entry `rules.r5.baseline` and its pin need no change; the catalog already lists `` `INS-` `` so no catalog edit is required; `doc/guides/change-lifecycle.md` needs no new registry entry (it is in the corpus baseline); `measurement-baseline.yaml` is already registered; the delivered `harness.telemetry` records do carry `runId`; and `packages/mcp`/`packages/opencode` expose no per-family surface that a new family would have to join.

## Blocking findings and their remediation targets

| # | Severity | Facet (primary) | Remediation target |
|---|----------|-----------------|--------------------|
| 1 | critical | plan_code_area_coverage | delivery_planning |
| 2 | critical | plan_code_area_coverage | delivery_planning |
| 3 | critical | cross_artifact_consistency | delivery_planning |
| 4 | major | plan_code_area_coverage | delivery_planning |
| 5 | major | plan_doc_update_coverage | delivery_planning |
| 6 | major | cross_artifact_consistency | specification |
| 7 | major | spec_completeness | specification |
| 8 | major | spec_completeness | specification |
| 9 | major | spec_completeness | specification |
| 10 | major | plan_code_area_coverage | delivery_planning |

No finding targets `delivery`. Findings 6–9 are specification-level and reopen `specification` (with 12/15 following in `test_planning`); findings 1–5 and 10 are planning-level and reopen `delivery_planning` only after the spec set is settled, so the plan is not re-scoped twice.

## Pause / decision routing

- `change`: findings 1–5, 10–12, 14–15 — settled by revising the plan and test plan.
- `system`: finding 13 — the `INS` promotion vs ODR-0002/`NG-5`; route to `@decision-advisor` for an ODR amendment or a reasoned no-amendment statement. Not a human pause: the ticket directs the adoption.
- `needs_human_input`: none. **Pause Required: no.**
- OQ-1 (`runId` identity) carries a recorded default and decision 62's authority; it is a measured post-merge observation, not an owner input.

## Note for iteration 2

This is the first readiness record for GH-434. Iteration 2 must mark each finding above as closed or **persistent**; the three criticals are the ones that will stall the lane at a phase boundary rather than at review, because each phase's own verify line goes red on the first commit that touches the identity.
