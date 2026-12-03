# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-415
Date: 2026-12-03
Pause Required: no
Reviewer: readiness-reviewer (adversarial DoR gate; read-only on source; zero git operations)

Inputs read together: the GitHub issue 415 body (five required behaviours, four acceptance
criteria, the delivery conventions) and its single owner comment (2026-12-03T14:07:08Z), both
unchanged since iteration 2 (issue OPEN, `updatedAt` 2026-12-03T14:07:08Z, one comment);
`readiness-review/readiness-iter-1.md` and `readiness-iter-2.md`; `chg-GH-415-spec.md` v1.7;
`chg-GH-415-test-plan.md` v1.2; `chg-GH-415-plan.yaml` v1.2; `chg-GH-415-pm-notes.yaml`;
`doc/decisions/TDR-0084-…boundary.md` (tracked, Proposed, last revised in `674cd8bb8`, not
touched by this remediation) and its index row; `feature-install-lifecycle.md:328`;
`README.md:106`; `doc/guides/onboarding-existing-project.md:85-88`, `:159`; `scripts/install.sh:43`;
and, to verify the plan's code-area claims, `packages/core/src/contracts/install.ts:248-256`,
`packages/core/src/domain/install-admission.ts:38-55`, `packages/adapters/src/repo/index.ts:84-117`
and the install block's `readCheckout` in `packages/cli/src/production.ts`.

The whole remediation is one commit (`59a2d034e`: plan +193, test plan +65, spec +25 lines
against `c29344e07`); the working tree is clean at `f0bdd2ea2`, so the three files read are the
committed ones.

Re-run this iteration (read-only): `pnpm exec jaiship plan validate GH-415` → `verdict=valid`,
`readyForDevelopment=true`; `pnpm exec jaiship lint plan GH-415` → `valid`;
`bun test` over `decision-record`, `install-ownership-split` and
`install-composition-absence` → 25 pass, 0 fail; `grep -rn 'TC-GH415-' tests/ scripts/.tests/
tests/conformance/` → 0 matches.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS (one new minor advisory, finding 1)
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Severity counts: critical 0, major 0 (blocking: none), minor 3, nit 8, info 1.

## Rationale (short)

No blocking finding remains. Iteration 2's two blockers are closed where they were raised and the
closure is three-way consistent: `install status` carries one remedy and the two-arm
`source-dirty` remedy lives only on the install run (spec §5.1.6 and §5.1.9, plan phase 3 and
phase 2 step 6, TDR-0084 DC-5); AC-12 now says the `unavailable` disposition and its cause are
carried in the install outcome and its text while the record keeps its previous claim, which is
exactly what §5.1.5, DM-3 and TC-GH415-CON-006 require, and the test plan's AC-12 row says the
same. The mechanical checks hold and were re-derived rather than read: the 64 case ids are one
set across the index, the detail headers and the plan; no old-prefixed id survives in any
artifact; every one of the 22 ACs is owned by a plan phase; the test plan's §3.1 rows and F
roll-up now mirror the per-case memberships in both directions; both plan validators pass.

The remediation introduced one new cross-artifact misalignment (finding 1, minor): test plan
v1.2 now asserts `ADOS_BRANCH` on `README.md` and on the onboarding guide, while the spec's
phrase rows for those two pages, AC-8 and the plan's landing instructions carry `--branch main`
only. It is a documentation-content assertion with no contract, behaviour or AC at stake, it is
satisfiable inside declared scope without breaking any rule, and it is a three-line test-plan
edit, so it does not block. Left unfixed it will surface as a red declared-transient arm at the
gate, so it is listed first and the PM is advised to apply it before delivery.

## Closure of the iteration-2 findings

| # | Iteration-2 finding | Status | Evidence |
|---|---|---|---|
| 1 | major: two-arm remedy on `install status` (plan phase 3) | CLOSED | Plan `:1293-1298`: one remedy for every condition, and the reason the two arms live on the install run's line (phase 2 step 6); `:1304-1308` keeps `source-dirty` and `unavailable` out of the conditions. The arms stay on the install run: phase 2 step 6 (`:1020-1034`), N2, N4, escalation trigger 2 (`:673`). No plan line puts the arms on `install status` (grep: none). Agrees with spec §5.1.6 (`:256`), §5.1.9 (`:294`) and TDR-0084 DC-5 (`:394`). Test plan TQ-4 (`:2173`) aligned: two arms, on the install run, never on status |
| 2 | major: AC-12 "carried in the install output and the record" | CLOSED | Spec AC-12 (`:612`): "carried in the install outcome and its text; the record keeps its previous claim"; §5.1.10 (`:300`) and §10 (`:442`) lost the two loose phrases. Consistent with §5.1.5 (`:238`), DM-3 (`:390`) and TC-GH415-CON-006. Test plan: AC-12 row (`:102`) says the same and names CON-006; SRC-002 step 4 (`:712`) and its expected outcome (`:716`) keep `unavailable` a disposition only |
| 3 | minor: no arm for a resolved candidate that fails a condition | PERSISTENT (not applied in test plan v1.2) | TC-GH415-SRC-006 still has three arms (`:818-820`); SRC-001 (`:678`) and SRC-003 (`:733`) seed no recorded source. Plan `:1155-1164` now says so by name |
| 4 | minor: declared transient (two suites red until lifecycle phase 7) | PERSISTENT, optional, bounded | Plan `:1959-1985`, `:2039-2040`. Unchanged by the PM's assignment; finding 1 below is what now threatens its green-claim |
| 5 | minor: stale "untracked TDR-0084" narrative | CLOSED | Spec `:567-568`, `:571`, `:632`. Plan: `:713-736`, conditional `:804-807`, exit criterion `:846-851`, N1 (`:440`), trigger (`:682`), phase 8 `:2186-2189` and `:2253-2256`. `git ls-files --error-unmatch` names the record; `git status --porcelain -- doc/decisions/` is empty. Remaining "untracked" hits are the changelog's history or concern untracked definition files |
| 6 | minor: `feature-install-lifecycle.md` §5 phrase row | CLOSED in the spec; derived lists lag (finding 4) | Spec row (`:577`) carries the stale phrase, which is literally at `feature-install-lifecycle.md:328`, and two required phrases |
| 7 | minor: AC-6 guide half without an assertion | CLOSED for the onboarding guide; a nit remains for the local install guide (finding 5) | Spec phrase row (`:581`), onboarding row (`:583`), AC-6 (`:606`). Test plan: DOC-001 step 4 (`:1857`), DOC-002 mapped to AC-6 (`:1872`, `:1883`), AC-6 row (`:96`) |
| 8 | nit: editorial residues | PERSISTENT (not assigned) | `:2081`, `:796`, `:2138` unchanged |
| 9 | nit: §3.1 rows vs index; the range-only id | CLOSED | Derived from the per-case `Related IDs`: the 22 AC rows and the F roll-up equal the memberships exactly (76 and 66 pairs, both directions empty on `comm`). TC-GH415-STA-003 is named in full (`:1259-1261`); all 64 ids now have a full mention in the plan |
| 10 | nit: TDR-0084 residues | PERSISTENT (record untouched; finding 10) | — |
| 11 | nit: `scripts/install.sh:43` outside N6 | CLOSED | Plan N6 (`:528-531`) and phase 5 (`:1565-1567`); the line is the header one-liner at the frozen URL |
| 12 | info | unchanged | — |

## Findings

No finding is blocking. Findings 1 is new and was introduced by the iteration-2 remediation;
findings 2, 3, 6, 8 and 10 are persistent; the rest are residuals or pre-existing items surfaced
by this iteration's re-read.

### 1. [minor] cross_artifact_consistency — test plan TC-GH415-SHELL-004 step 3 (`:1284`), TC-GH415-DOC-001 step 4 (`:1857`), TC-GH415-DOC-002 step 2 (`:1883`), §3.1 AC-6 row (`:96`); spec §16.1.1 rows `:583`, `:585`, AC-8 (`:608`), AC-6 (`:606`); plan v1.2 `:7`, `:276`, `:1916-1922`, `:1972-1978`, `:2022-2024`, `:2160-2174`, `:2270-2277` — NEW

Gap: Test plan v1.2 requires `ADOS_BRANCH` on two pages: SHELL-004 step 3 ("both documents state
`--branch main` and `ADOS_BRANCH`", the documents being `README.md` and the onboarding guide),
DOC-001 step 4 and DOC-002 step 2 (onboarding guide). Nothing else carries it there. The spec's
phrase rows require `--branch main selects the public baseline` for the onboarding guide and no
selector at all for `README.md`; AC-8 names `--branch main` only; and the plan lands exactly
that: phase 7 writes `--branch main` into `README.md` while citing "TC-GH415-SHELL-004 step 3"
in its v1.1 meaning, states "the README arm is GREEN at this commit", and phase 8 hands
`@doc-syncer` four phrases with no `ADOS_BRANCH`, saying the reconciliation "turns the two
declared transient arms green". Plan v1.2 says why (`:7`): it was written against test plan
v1.1 and landed in the same commit as v1.2. Only AC-6's parenthetical (`--branch`/`ADOS_BRANCH`)
could be read to support the token, and only for the onboarding guide; `README.md` is not an
AC-6 surface. Consequence if left: with the suites written from the test plan and the pages
landed from the plan, the onboarding-guide arms of `scripts/.tests/test-install.sh` and
`tests/checks/install-lifecycle-docs.test.ts` stay red after the reconciliation, the README arm
is red at the phase-7 commit (against `:1976` and `:2039-2040`), and the phase-8 Definition-of-
Done line at `:2270-2277` is false until one token is added to two pages. That is one fixer loop
at lifecycle phase 9, inside declared scope and against no rule, which is why this is minor.
The condensed §3.1 AC-6 row (`:96`) has the same origin in weaker form: it scopes the
copy-by-name/no-delete rule and the destination root to both guides, where AC-6 (`:606`) scopes
them to the shell help and the local install guide. No test asserts the over-claim.
Suggested remediation target phase: test_planning
Suggested fix: Restore the v1.1 wording in the three steps (`--branch main` as the public-baseline
selector; DOC-002 `"--branch main selects the public baseline"`), which matches AC-8, both
phrase rows and the plan, and scope the condensed AC-6 row as AC-6 does. If both selectors are
wanted on those pages instead, add `ADOS_BRANCH` to the two §16.1.1 rows and to the plan's two
landing clauses (specification, delivery_planning). Either side closes it; no re-run of this gate
is needed for a change of this size.

### 2. [minor, persistent] test_traceability — test plan TC-GH415-SRC-006 (`:818-826`), SRC-001 (`:678`), SRC-003 (`:733`); plan phase 2 exit criterion (`:1155-1164`)

Gap: Iteration-2 finding 3, unapplied. The no-fall-through rule is normative in spec §5.1.2
(`:185`), TDR-0084 C-1 (`:137`) and its Verification Criteria (`:558`), and each names the proving
arm: a recorded `sourceCheckout` that would have matched is neither read nor tried. No case
exercises it: SRC-006 arm 3 has the artifact directory resolve at X and be accepted, so it cannot
distinguish a handler that falls through on a failed condition. The plan's exit criterion now
cites the arm as "TC-GH415-SRC-006's and is not yet in test plan v1.1"; the test plan is v1.2 and
the arm is still absent, so the plan cites evidence that does not exist. The plan's own step 1
(`:941-983`) states the rule unambiguously, which bounds the risk.
Suggested remediation target phase: test_planning
Suggested fix: Add SRC-006 arm 4 as suggested in iteration 2 (artifact directory resolves at Y
and is dirty at X while the record names a clean source at X; assert the first candidate's
outcome, zero writes, and that the recorded checkout is never read); update the plan's citation.

### 3. [minor, persistent, optional] plan_doc_update_coverage, cross_artifact_consistency — plan "DECLARED TRANSIENTS" (`:417`), phase 7 (`:1959-1985`, `:2039-2040`)

Gap: Iteration-2 finding 4, unchanged by assignment. `tests/checks/install-lifecycle-docs.test.ts`
and `scripts/.tests/test-install.sh` are red on the onboarding-guide arm from the phase-7 commit
until lifecycle phase 7. It is bounded as declared: excluded from phase 7's verify lines, no
battery in the window, first push at lifecycle phase 11.
Suggested remediation target phase: delivery_planning
Suggested fix (optional): as in iteration 2. Finding 1 should be settled first, since it decides
what turns these arms green.

### 4. [nit] system_spec_consistency — plan phase 8, the `feature-install-lifecycle.md` input (`:2103-2132`); test plan TC-GH415-DOC-002 steps 1-2 (`:1882-1883`); spec §16.1.1 row (`:577`); `feature-install-lifecycle.md:328`

Gap: The residual of iteration-2 finding 6. The spec row is fixed and accurate, and DOC-002's
oracle is that table row by row, so coverage holds by reference. The derived lists lag it: the
plan's restated required phrases omit the two v1.7 additions and its stale list omits
"at install time only the delivered git read is used", and its §5 clause ("two git reads and the
definitions source read", `:2116-2118`) still does not name the no-`git` outcome; the plan also
restates the destination phrase as "else the home default" where the row reads
"else `<home>/.config/opencode`". DOC-002 steps 1-2 do not enumerate the new phrases either. One
observation for `@doc-syncer`: the row leaves the neighbouring clause "a host without `git` is
admitted and recorded `unverified`" standing, and the delivered topology read spawns no process
(`packages/adapters/src/repo/index.ts:84-117`), so that clause describes provenance and the new
required phrase describes the definitions; the two will read side by side after the rewrite.
Current truth's imprecision, not this change's.
Suggested remediation target phase: delivery_planning (mirror the row's phrases in the phase-8
restatement)
Suggested fix: Copy the row's stale and required phrases into the phase-8 restatement verbatim.

### 5. [nit] test_traceability — test plan TC-GH415-DOC-001 steps 1-3 (`:1854-1856`), TC-GH415-DOC-002 (`:1882-1883`); spec `local-install.md` row (`:581`), AC-6 (`:606`)

Gap: The residual of iteration-2 finding 7. The onboarding guide's half of AC-6 is asserted
(DOC-001 step 4, DOC-002). The local install guide's default-branch and selector statement is
pinned only by DOC-002's manual row inspection: the phrase row gained "the default branch
main-tools and how to select main", but DOC-001 steps 1-3, which the suite asserts by grep, were
not extended.
Suggested remediation target phase: test_planning
Suggested fix: One DOC-001 step asserting the branch phrase on `doc/guides/local-install.md`.

### 6. [nit, persistent] test_traceability — test plan §6.4 (`:2081`), SRC-005 step 7 (`:796`), §7.2 (`:2138`)

Gap: Iteration-2 finding 8, not assigned. §6.4 states "one commit read, one status read" without
the at-most-once bound NFR-3 and SRC-006 step 4 carry; SRC-005 step 7 says `bun run
build:binary` where §6.2 allows one real build (plan N4 resolves it with a second fixture
identity); §7.2 says "both guides' one-liners" where only the onboarding guide carries one.
Suggested remediation target phase: test_planning
Suggested fix: Align the three phrases.

### 7. [nit] cross_artifact_consistency — test plan §2 (`:71`), frontmatter `last_updated` (`:6`); plan v1.2 header (`:7`) and its 13 "spec v1.6" pins

Gap: Metadata lag from one commit carrying all three revisions. The test plan cites the spec as
v1.6 (it is v1.7); the plan pins "spec v1.6" throughout and states it was authored against test
plan v1.1, which is the origin of finding 1; the test plan's `last_updated`
(2026-12-03T19:30:00Z) is ahead of its own commit time. Section references still resolve.
Suggested remediation target phase: test_planning, delivery_planning
Suggested fix: Re-pin the versions when finding 1 is applied.

### 8. [nit] ac_quality — spec AC-12 (`:612`); §5.1.2 order 2 (`:182`); test plan SRC-006 arm 1 (`:818`, `:823`), SRC-002 arm A (`:705`) — pre-existing, not introduced by the remediation

Gap: AC-12's Given, "a compiled artifact in a directory that resolves to no stable checkout",
omits "and no recorded source checkout resolves". Read literally it is contradicted by the
order's second row and by TC-GH415-SRC-006 arm 1, which is mapped to AC-12 and installs from the
record. SRC-002 arm A's precondition carries the precise form, so the proving case is sound.
Suggested remediation target phase: specification
Suggested fix: Add the clause to AC-12's Given.

### 9. [nit] spec_completeness — spec Appendix A (`:698`)

Gap: "Both the shell help and the guide" predates AC-6's two guides.
Suggested remediation target phase: specification
Suggested fix: "the shell help and both guides".

### 10. [nit, persistent] decision_capture — TDR-0084 `:41`, `:522`, `:523`, `:595`, and DC-5 (`:394`) with its Verification Criteria (`:558`)

Gap: Iteration-2 finding 10 stands (record untouched since `674cd8bb8`): the REWORK revision
entry's "with one commit or revert as the remedy" under a present-tense heading, superseded by
`:610` and `:620`; `governance.performers` and step 6 do not name the onboarding guide; step 5
lists "clean-then-rerun" without the commit arm. One more of the same weight: DC-5 and `:558`
say status after a `source-dirty` run is "`stale`, `unknown` or `absent` … never a clean bill",
which omits `current` and `modified`; when the installed set already is the running revision's, a
later `source-dirty` run leaves a truthful `current`. The spec's wording, "the destination's true
condition" (AC-22, SRC-003 step 5), is the correct one. The record agrees with both fixes this
gate asked for (DC-5 places the two arms on the install run; C-2 keeps the group byte-identical).
Suggested remediation target phase: specification (routed by `@pm` to `@decision-advisor`)
Suggested fix: Mark the superseded phrase; add the guide and the commit arm; replace the
enumeration with "the destination's true condition".

### 11. [nit] cross_artifact_consistency — plan phase 2 step 6 (`:1020`); spec §10 (`:438`)

Gap: "Every non-`current` disposition carries its own remedy" (plan) and "a non-`current`
condition adds one remedy line" on the `install` line (spec): `current` is a status condition,
not a disposition (DM-6). Meaning is clear from the next clause.
Suggested remediation target phase: specification, delivery_planning
Suggested fix: "every refusal disposition".

### 12. [info] cross_artifact_consistency, decision_capture — unchanged judgements

Gap: none blocking. The lane-surface reading, the TDR's `Proposed` status with human acceptance
at the pull request, and the per-phase gate evidence model stand as recorded in iterations 1 and
2. The ticket and its single owner comment are unchanged. No decision surfaced here needs human
input: every finding is a change-document correction, and the one open product question in
finding 1 (whether both selectors appear on two documentation pages) is already answered by the
spec's phrase rows.
Suggested remediation target phase: none (recorded).

## Judgements the PM asked for

- **B1 (plan).** Closed. Phase 3 states one remedy for every condition and why status cannot
  carry the two arms (`:1293-1298`); the arms are on the install run's `source-dirty` line only
  (phase 2 step 6, `:1020-1034`), and spec §5.1.6, §5.1.9 and TDR-0084 DC-5 say the same.
- **B2 (spec).** Closed. AC-12 (`:612`): the disposition and its cause are carried in the
  install outcome and its text and the record keeps its previous claim. The test plan's AC-12
  row (`:102`) matches and adds TC-GH415-CON-006 to its evidence.
- **The cheap minors.** TQ-4: closed (`:2173`). The §5 phrase-table row: closed in the spec
  (stale phrase verified at `feature-install-lifecycle.md:328`); derived lists lag (finding 4).
  AC-6's onboarding-guide half: asserted (DOC-001 step 4, DOC-002 mapped to AC-6). The stale
  TDR narrative: corrected in the spec and the plan.
- **22/22 ACs.** Hold. Every AC-1..AC-22 is named by at least one plan phase, and the 22 AC rows
  of §3.1 equal the per-case `AC-` memberships exactly.
- **64/64 case ids.** Hold. The §5.1 index and the §5.2 headers are the same 64 ids
  (7 + 14 + 7 + 4 + 3 + 6 + 11 + 6 + 6); the plan names all 64 in full; the ledger re-counts
  2 + 23 + 11 + 6 + 12 + 5 + 0 + 5 = 64. Three cases trace to an NFR rather than an AC
  (CON-005, DEF-007, DEST-007), inside the Definition of Done through their §3.3 rows.
- **0 old ids.** Hold: no `TC-(DEF|SRC|STA|DEST|SHELL|LIFE|CON|DOC|GATE)-NNN` without the
  `GH415` segment in the spec, the test plan or the plan; corpus grep 0.
- **`plan validate` / `lint plan`.** Both valid; `readyForDevelopment=true`.
- **The onboarding guide in all three artifacts.** Declared with a phase: spec §16.1 (`:557`),
  §16.1.1 (`:583`), AC-6, AC-8; test plan §2 (`:80`), DOC-001, DOC-002, SHELL-004, §7; plan
  DOC-UPDATE DECLARATION (`:308`), phase 7 narrative, phase 8 input (`:2160-2174`) and
  `scope.files` (`:2287`).
- **The no-fall-through rule.** Consistent across spec §5.1.2, plan phase 2 step 1 and TDR-0084
  C-1, and it contradicts neither the record group nor the status report. One proving arm is
  still missing (finding 2).
- **The split remedy.** Consistent across the spec (§5.1.2, §5.1.9, §8.5, §10, RSK-13, §16.2,
  §18, §22, AC-22, Appendix D), SRC-005's two arms, TQ-4, plan phase 2 step 6 with N2, N4 and
  trigger 2, and TDR-0084 DC-2 and DC-5.
- **The token prefix rule.** Consistent: spec §5.1.8, DEC-9, AC-19, Appendix C; SRC-SHELL-005's
  five arms with a nine-character `--short`; plan phase 5 (`:1574-1585`).
- **`dod_defined`.** §17.1 is unchanged and testable; with AC-12 corrected, no clause of it is
  contradicted by another rule.

## Decision routing

- `change`: findings 1-9 and 11 (change documents). None is `system` or precedent-setting.
- TDR-0084 residues (finding 10) route through `@pm` to `@decision-advisor`; the record stays
  `Proposed` and the owner accepts it at the pull request.
- `needs_human_input`: none. No pause flag.

## Next steps

No phase is reopened. Advisories, in the order worth taking them: finding 1 (test_planning, three
lines, before delivery), finding 2 (test_planning, one arm), then the nits at the PM's
discretion. The gate is `READY`; delivery may start on the artifacts as committed.
