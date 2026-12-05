# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-415
Date: 2026-12-03
Pause Required: no
Reviewer: readiness-reviewer (adversarial DoR gate; read-only on source; zero git operations)

Inputs read together: the GitHub issue 415 body (five required behaviours, four acceptance
criteria, the delivery conventions) and its single owner comment (2026-12-03T14:07:08Z, the
section-5 surface check), both unchanged since iteration 1;
`readiness-review/readiness-iter-1.md`; `chg-GH-415-spec.md` v1.6; `chg-GH-415-test-plan.md`
v1.1; `chg-GH-415-plan.yaml` v1.1; `chg-GH-415-pm-notes.yaml`;
`doc/decisions/TDR-0084-…boundary.md` (now tracked) and its index row and paragraph
(`doc/decisions/00-index.md:115`, `:256`); `feature-install-lifecycle.md` §3.7, §3.13, §5;
`doc/guides/onboarding-existing-project.md:85-87`, `:159`; `README.md:106`;
`doc/guides/local-install.md:33`, `:55`, `:100`, `:118`.

Re-run this iteration (read-only): `pnpm exec jaiship plan validate GH-415` → `verdict=valid`,
`readyForDevelopment=true`; `pnpm exec jaiship lint plan GH-415` → `valid`;
`bun test tests/checks/decision-record.test.ts` → 17 pass; `grep -rn 'TC-GH415-' tests/
scripts/.tests/ tests/conformance/` → 0 matches. Compared against the committed prior
versions: spec v1.4 (`923fbd378`), plan v1.0 (`42ad8a879`), test plan v1.0 (`b1406f155`).

## Facet Summary

- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Severity counts: critical 0, major 2 (blocking), minor 5, nit 4, info 1.

## Rationale (short)

Iteration 1's three blocking findings are closed where they were raised, and the mechanical
checks hold: the 64 case ids are change-scoped and identical across the index and the detail
sections, no old-prefixed id remains in the spec, the test plan or the plan, the 22/22 AC and
64/64 TC ownership still holds with nothing orphaned, the onboarding guide is declared in all
three artifacts with a phase, and the no-fall-through rule contradicts neither the record
group nor the status report. The gate stays closed for one reason: the remediation itself
introduced two clauses that cannot hold as written, both cheap to remove now and certain to
cost a stop later.

1. The plan's finding-2 fix was applied one surface too far. Plan v1.1 phase 3 now tells the
   coder that `install status` states the two-arm `source-dirty` remedy "when the condition was
   produced by a `source-dirty` install". `install status` cannot know that: a `source-dirty`
   run writes nothing to the record group, the group has no disposition member, and status
   reads the record and the destination only. The clause contradicts the spec, TDR-0084 DC-5
   and the plan's own next bullet, and it is executable only through a new record member or a
   second store, both fenced.
2. The finding-8 rewording of AC-12 added that the `unavailable` disposition is "carried in the
   install output and the record". The record cannot carry it: §5.1.5, DM-3, TDR-0084 C-2 and
   TC-GH415-CON-006 all require an `unavailable` run to leave the record byte-identical. One
   clause of a Definition-of-Done key is therefore unprovable, and `dod_check` judges AC-12
   from evidence.

## Closure of the iteration-1 findings

| # | Iteration-1 finding | Status | Evidence |
|---|---|---|---|
| 1 | major: ten colliding TC ids | CLOSED | 64 unique `TC-GH415-<FAMILY>-NNN` ids; the §5.1 index and the §5.2 headers are the same set (diff empty); 0 old-prefix ids in the spec, test plan and plan (the pm-notes keeps six, inside its dated retro and verdict notes); corpus grep 0; plan ledger re-counted 2 + 23 + 11 + 6 + 12 + 5 + 0 + 5 = 64; `plan validate` and `lint plan` re-run valid |
| 2 | major: AC-22's committed arm | CLOSED as raised; the fix over-reached in plan phase 3 (finding 1) | Spec v1.6: §5.1.2 (`:195`), §5.1.9 (`:294`), §8.5 (`:411`), §10 (`:438`), RSK-13 (`:460`), §16.2 (`:593`), §18 (`:636`), §22 (`:665`), AC-22 (`:622`), Appendix D (`:744-745`). Test plan: TC-GH415-SRC-005 in two arms (`:789-797`), AC-22 and RSK-13 rows, F7 and F7b. Plan: phase 2 step 6 (`:951-969`), N2, N4 (`:448-461`), exit criteria (`:1083-1089`), escalation trigger (`:613`). TDR-0084: DC-2 (`:378`), DC-5 (`:394`), C-1 verification (`:137`), Verification Criteria (`:558`), Negative Outcomes, Communication Plan, Rollback, trigger 10, and a dated revision entry (`:610-618`) |
| 3 | major: onboarding guide undeclared | CLOSED | Spec §16.1 (`:557`), §16.1.1 (`:583`), AC-8 (`:608`). Test plan: §2 (`:80`), TC-GH415-DOC-001 steps 4-5 (`:1857-1858`), TC-GH415-DOC-002 steps 1-2 (`:1882-1883`), TC-GH415-SHELL-004 steps 2-3 (`:1283-1284`), §7 map (`:2106`). Plan: DOC-UPDATE DECLARATION (`:256-262`), phase 8 `scope.files` (`:2214`), the phase-7 input with its four required phrases (`:2089-2103`), TC-GH415-SHELL-004 and TC-GH415-DOC-001 owned by phase 8 (`:2015-2022`). Residual: finding 4 (minor) |
| 4 | minor: TC-DEF-007 outside the DoD union | CLOSED | §3.3 NFR-10 row (`:160`); index (`:238`); F-11 roll-up (`:130`); plan phase 2 (`:850`) |
| 5 | minor: TC-SRC-006 "exactly once" unsatisfiable | CLOSED | Step 4 (`:826`); NFR-3 (`:424`); plan member-names block (`:355-360`). Residual nit: §6.4 (`:2081`) |
| 6 | minor: failed-read arm undeclared | CLOSED for the contract, the tests and the plan; PARTLY CLOSED for the documentation (finding 6, persistent) | F-2 (`:147`), §5.1.2 (`:183`, `:189`), DM-6 (`:393`), AC-12 (`:612`); TC-GH415-SRC-002 arm B (`:706`, `:711`); plan phase 2 step 1 (`:903-908`), exit criteria (`:1090-1095`), escalation trigger (`:629`); TDR DC-2 (`:374`). The reworded AC-12 carries finding 2 |
| 7 | minor: fall-through stated only in the plan | CLOSED in the spec, the TDR and the plan; one test residual (finding 3) | Spec §5.1.2 (`:177-185`), F-2, NFR-3, DEC-1 (`:502`), Appendix C (`:723`); TDR C-1 (`:135`), DC-2, DC-6, ALT-7, Negative Outcomes (`:486`), step 2 (`:519`), Verification Criteria (`:557`), dated revision (`:620-628`); plan phase 2 step 1 (`:876-918`), N3, exit criteria, escalation trigger (`:629`) |
| 8 | minor: AC-12 disposition vs status | CLOSED; the rewording introduced finding 2 | AC-12 (`:612`); TC-GH415-SRC-002 step 4 (`:712`) |
| 9 | minor: adapters module + injected runner | CLOSED | Spec §16 (`:525`), §16.1 (`:544`), §13 (`:481`); plan phases 1 and 2 (conditional), N3 (`:416-428`), TC-GH415-CON-005's scan target (`:1014-1021`); I-1 closed (`:540-547`) |
| 10 | minor: phase-7 transient | CLOSED for `local-install.md` (option a); the finding-3 fix created a second instance of the class (finding 4) | Plan phase 7 (`:1860-1879`) |
| 14 | nit: §3.1 rows vs index | CLOSED as raised; a conservative asymmetry remains (finding 9) | AC-1 row (`:91`), F-1 roll-up (`:120`), AC-4 row (`:94`) |
| 15 | nit: index declared unconditionally | CLOSED; the same logic now applies to the record (finding 5) | Plan phase 1 (`:661-663`, `:743-744`) |
| 11-13 | info | unchanged | — |

## Findings

Blocking findings are marked **blocking**; everything else is advisory. Findings 1 and 2 were
introduced by the iteration-1 remediation; finding 6 is persistent; finding 7 pre-dates it.

### 1. [major] cross_artifact_consistency — plan v1.1 phase 3, the `install status` remedy bullet (`:1221-1229`) — **blocking**

Gap: The bullet tells the coder that "when the condition was produced by a `source-dirty`
install, the remedy line states the TWO ARMS". That remedy line belongs to the `install status`
group, and status cannot determine its own condition. A `source-dirty` run writes nothing to the
record's definitions group (spec §5.1.5 `:238`, AC-22, TDR-0084 C-2 `:144`); the group carries
revision, names, digest and instant and no disposition or cause (DM-3 `:390`); and `install
status` reads the record and the destination only, with no source-checkout read (§5.1.6 `:246`,
NFR-4, TDR-0084 DC-5 `:392`). So the clause (a) contradicts the spec's status remedy, which is
the one command and, without a source, the bootstrap path (§5.1.6 `:256`, §5.1.9 `:293`,
§10 `:439`); (b) contradicts TDR-0084 DC-5, which gives `install status` "the one-command remedy"
after a `source-dirty` run and places the two arms on the install run; and (c) contradicts the
plan's own next bullet (`:1235-1239`: "install status cannot see the checkout"). It can be
implemented only by persisting the last definitions disposition, which is a record contract the
spec does not declare or a second store the escalation triggers forbid (`:617`, `:630`). No
phase-3 exit criterion or test cites the clause (`:1292-1316`; phase 3's scope holds no record
file, `:1317-1332`), so it is an instruction without an evidence path. Plan v1.0 had no such
sentence (`42ad8a879:978-983`); it was added as "phase 3's remedy bullet" in the v1.1 changelog.
A coder who follows the plan must invent state or deviate from it; either is a stop in delivery.
Suggested remediation target phase: delivery_planning (test_planning for TQ-4)
Suggested fix: Delete the sentence from phase 3's remedy bullet; the two-arm remedy stays where
phase 2 step 6 and N4 put it, on the install run's `source-dirty` line. Align test plan TQ-4
(`:2173`), which still names `source-dirty` as "commit-or-revert then re-run": the install run's
remedy class is the two arms, and `install status` after any such run names the one command.

### 2. [major] ac_quality — spec v1.6 §17 AC-12 (`:612`) — **blocking**

Gap: AC-12 requires the `unavailable` disposition with its cause to be "carried in the install
output and the record". The record cannot carry it. §5.1.5 (`:238`) and DM-3 (`:390`) declare
that an `unavailable` run "writes nothing to the group and lets the record keep its previous
claim", the group has no member for a disposition or a cause, TDR-0084 C-2's verification
(`:144`) requires the group to stay byte-identical on an `unavailable` run, and the test plan
pins exactly that (TC-GH415-CON-006 `:1802`, TC-GH415-CON-007 `:1830`), as does the plan's phase
2 step 5 (`:946-950`). The clause is therefore unprovable, and the evidence for the neighbouring
rule is direct counter-evidence. `dod_check` reads AC-12 from evidence, so this is a guaranteed
dispute at the Definition of Done or a mid-delivery reopen of the specification. v1.4's AC-12
(`923fbd378:603`) had no such clause; the v1.5 rewording added it while closing finding 8.
Suggested remediation target phase: specification
Suggested fix: "…with its reported cause, carried in the install outcome and its text; the
record keeps its previous claim". While there, align the two older loose phrases that invited
it: §5.1.10's "reflected in the record's previous claim" (`:300`) and §10's "visible in three
places at once (output, record, status)" (`:442`).

### 3. [minor] test_traceability, cross_artifact_consistency — test plan TC-GH415-SRC-006 (`:817-830`), TC-GH415-SRC-001 (`:678`), TC-GH415-SRC-003 (`:733`); TDR-0084 C-1 verification (`:137`) and Verification Criteria (`:557`); plan phase 2 exit criteria (`:1090-1103`)

Gap: The no-fall-through rule is normative in spec v1.6 and in TDR-0084, and both name the
proving arms: "a recorded `sourceCheckout` that would have matched is neither read nor tried"
and "a resolved checkout that is dirty at X reports `source-dirty` and likewise tries nothing
further". No case exercises either. SRC-006 arm 3 has the artifact directory resolve at X and
be accepted, so it cannot distinguish a handler that falls through on a failed condition;
SRC-001 and SRC-003 seed "a record naming W" and no acceptable recorded source. An
implementation that falls through passes every declared arm. The plan's exit criterion claims
"the no-fall-through rule holds" and cites TC-GH415-SRC-002 arm B, which proves only that an
unperformable read is terminal.
Suggested remediation target phase: test_planning (delivery_planning for the cited evidence)
Suggested fix: Add SRC-006 arm 4: the artifact directory resolves at Y (then dirty at X) while
the record names a clean `sourceCheckout` at X; assert the first candidate's outcome is
reported, zero writes, and the recorded checkout is never read. Cite it in the exit criterion.

### 4. [minor] plan_doc_update_coverage, cross_artifact_consistency — plan v1.1 "DECLARED TRANSIENTS" (`:362-381`), phase 7 (`:1876-1879`, `:1888-1914`, `:1941-1944`, `:1968-1970`)

Gap: The finding-3 fix makes two existing suites red by design from the phase-7 commit until
lifecycle phase 7: `tests/checks/install-lifecycle-docs.test.ts` (TC-GH415-DOC-001 steps 4-5)
and `scripts/.tests/test-install.sh` (TC-GH415-SHELL-004's onboarding-guide arm). This is the
finding-10 class. The plan closed it for `local-install.md` by landing the pinned lines with
the suite, then declines for the onboarding guide because "that page is `@doc-syncer`'s by spec
section 16.1" (`:1876-1879`), which is equally true of `local-install.md`. Both pages are now
pinned, and `doc/guides/**` is delivery-writable. As declared it is bounded: excluded from the
phase-7 verify lines, no battery inside the window, first push at lifecycle phase 11.
Suggested remediation target phase: delivery_planning
Suggested fix (optional, closes the transient): land the onboarding guide's three statements in
plan phase 7 with the suites and add `doc/guides/onboarding-existing-project.md` to that phase's
scope; `@doc-syncer` keeps the rest of the page.

### 5. [minor] cross_artifact_consistency, plan_code_area_coverage — plan "DECLARATION DISCIPLINE" (`:276-285`), phase 1 title and summary (`:638-640`), narrative (`:653-667`), exit criterion (`:781-787`), phase 8 note (`:2114-2117`); spec §16.1 (`:567-568`), §13 (`:484`), §18 (`:632`), Appendix E (`:758`)

Gap: TDR-0084 is tracked. Commit `6adf39061` (2026-12-03 18:09 +0100) added the record as a new
file, before plan v1.1 was authored; `git ls-files` names it and `git status --porcelain --
doc/decisions/` is empty. The plan still calls it "NEW, untracked at authoring time", titles
phase 1 "stage TDR-0084 with its index row", and makes its landing an exit criterion; the spec
still lists it as a "new decision record" that delivery stages "with its index row in the same
commit". Harmless in effect, since a declared file left untouched is an `undeclared-missing`
observation (`plan-diff.ts:61-71`), and the record's end state is what the escalation trigger
wants. The narrative is false as written.
Suggested remediation target phase: delivery_planning, specification
Suggested fix: Mark the record conditional in phase 1, as the index already is (finding 15's
logic); reword the exit criterion to "remains tracked, Proposed, with its index row"; reword the
spec's four rows to say the record is already committed on the change branch.

### 6. [minor, persistent] system_spec_consistency — spec §16.1.1, the `feature-install-lifecycle.md` row (`:577`); `feature-install-lifecycle.md:328`; plan phase 8 (`:2045-2047`); TDR-0084 step 6 (`:523`)

Gap: Finding 6's documentation half. Current truth says "at install time only the delivered git
read is used, and a host without `git` is admitted and recorded `unverified`" (`:328`). The
change makes that stale: two reads, and on a host without `git` the definitions report
`unavailable` with cause `git-unreadable`. The phrase table has no stale or required phrase for
the sentence, the plan's phase-8 clause for §5 names the two reads but not the no-`git` outcome,
and TC-GH415-DOC-002 inspects the table row by row.
Suggested remediation target phase: specification
Suggested fix: Add the stale phrase and a required one ("a host without `git` installs the
binary and reports the definitions `unavailable`") to the row; add the outcome to the phase-8
clause.

### 7. [minor] test_traceability — test plan §3.1 AC-6 row (`:96`), §3.4 (`:177`), TC-GH415-DOC-001 steps 1-3 (`:1854-1856`); spec AC-6 (`:606`), Appendix A (`:698`), §16.1.1 `local-install.md` row (`:581`); plan phase 8 (`:2079-2080`)

Gap: AC-6 requires `scripts/install.sh --help` and the local install guide to state the default
branch and how to select another. The help half is asserted (TC-GH415-SHELL-001). The guide half
is mapped to TC-GH415-DOC-001, whose steps assert the one command, status, the repair command,
the no-delete rule and the destination root, and never the default branch or the selector; the
phrase row has no branch phrase either. The plan lands the statement (`:2079-2080`), so the
content arrives; nothing pins it. Pre-existing since v1.0 and not raised in iteration 1;
surfaced while verifying finding 3. The ticket's own criterion is met by the shell help.
Suggested remediation target phase: test_planning (specification for the phrase row)
Suggested fix: Add a DOC-001 step and a required phrase for the guide's default branch and
selector.

### 8. [nit] cross_artifact_consistency — test plan §6.4 (`:2081`), TC-GH415-SRC-005 step 7 (`:796`), §7.2 (`:2138`); spec AC-8 (`:608`), DM-2 (`:389`)

Gap: Editorial residues of the remediation. §6.4 states "one commit read, one status read"
without the at-most-once bound. SRC-005 step 7 says `bun run build:binary` where §6.2 allows one
real build, in LIFE-005; plan N4 (`:458-461`) resolves it with a second fixture identity and
the case should say so. §7.2 says "both guides' one-liners": only the onboarding guide carries
one; the other is `README.md`'s. AC-8 says the test plan traces both documents "under its
TC-DOC family" while README's one-liner is asserted by TC-GH415-SHELL-004. DM-2 reads "and and".
Suggested remediation target phase: test_planning, specification
Suggested fix: Align the five phrases.

### 9. [nit] test_traceability, cross_artifact_consistency — test plan §3.1 rows vs §5.1 index; plan ledger (`:173`), phase 3 ownership (`:1190`)

Gap: Finding 14's defect class is gone: no AC row lists a case whose index entry omits that AC.
The reverse asymmetry remains in 15 places (for example DEF-014 and SRC-006 under AC-12,
SHELL-010 and SHELL-011 under AC-19, GATE-003 under AC-20), which is conservative. In the plan,
TC-GH415-STA-003 appears only inside the range "TC-GH415-STA-001 to 006", so a per-id grep finds
no owner line for it.
Suggested remediation target phase: test_planning, delivery_planning
Suggested fix: Mirror the index in the rows; name the id once in phase 3's ownership block.

### 10. [nit] decision_capture — TDR-0084 `:595`, `:41`, `:522`, `:523`

Gap: The REWORK revision entry still reads "with one commit or revert as the remedy" under a
present-tense "Corrected statements now carried by this record" heading; the two later entries
(`:610`, `:620`) supersede it in substance. `governance.performers` (`:41`) and Implementation
Plan step 6 (`:523`) do not name the onboarding guide that spec v1.6 assigns to phase 7. Step 5
(`:522`) lists "clean-then-rerun" without the commit arm that C-1's verification and the
Verification Criteria carry.
Suggested remediation target phase: specification (routed by `@pm` to `@decision-advisor`)
Suggested fix: Mark the superseded phrase in the older entry; add the guide and the arm.

### 11. [nit] plan_code_area_coverage — plan N6 (`:471-478`); `scripts/install.sh:43`

Gap: The script's header comment repeats the one-liner at the frozen `main` URL. N6's site list
does not include it, and TC-GH415-SHELL-004 step 1's single-declaration scan will meet it.
Suggested remediation target phase: delivery_planning
Suggested fix: Add `:43` to N6's sites.

### 12. [info] cross_artifact_consistency, decision_capture — unchanged judgements

Gap: none blocking. The lane-surface reading, the TDR's `Proposed` status with human acceptance
at the pull request, and the per-phase gate evidence model stand as recorded in iteration 1
(findings 11 to 13). The ticket and its single owner comment are unchanged. No human pause is
needed for any decision surfaced here: findings 1, 2 and 5 are change-document corrections.
Suggested remediation target phase: none (recorded).

## Judgements the PM asked for

- **The re-prefix.** No mismatch. The index and the detail headers hold the same 64 ids; the
  plan's ledger, per-phase ownership blocks, exit criteria and escalation triggers carry the
  `TC-GH415-` prefix with no old id left; the delivered corpus has no `TC-GH415-` match.
- **22/22 and 64/64.** They hold and nothing is orphaned. Every AC is named by at least one plan
  phase's `# AC:` line; every case is owned by one phase. Two cases are owned by halves and
  say so: TC-GH415-GATE-001 (the changeset half in phase 1, the gate half in phase 8) and
  TC-GH415-SHELL-004 (script arm authored in phase 5, README arm in phase 7, onboarding-guide arm
  at the reconciliation; owner phase 8).
- **The split remedy.** Closed in the spec, the test plan and the TDR. It left one contradiction,
  in the plan's phase 3 (finding 1, blocking).
- **The onboarding guide.** Declared with a phase in all three artifacts: lifecycle phase 7 by
  `@doc-syncer`, declared by plan phase 8. Its declaration creates a declared transient of the
  finding-10 class (finding 4, minor).
- **The no-fall-through rule.** It contradicts neither the record group nor the status: a refused
  candidate writes nothing to the group (§5.1.5), and status reports the destination's true
  condition from the record and the destination (§5.1.6). One test arm is missing (finding 3).
- **`dod_defined`.** §17.1 is unchanged and testable, except AC-12's record clause (finding 2),
  counted under ac_quality.
- **`plan_coverage`.** Unchanged from iteration 1; the onboarding guide is now inside phase 8's
  declared scope.

## Next remediation targets

- delivery_planning: findings 1, 4, 5 (and the plan halves of 3, 9, 11) — blocking: 1
- specification: findings 2, 5, 6, 7 (and 8, 10) — blocking: 2
- test_planning: findings 3, 7 (and TQ-4 under 1, plus 8, 9)

Re-run this gate after the two blocking clauses are removed (iteration 3, the last before a
stalemate goes to the human).
