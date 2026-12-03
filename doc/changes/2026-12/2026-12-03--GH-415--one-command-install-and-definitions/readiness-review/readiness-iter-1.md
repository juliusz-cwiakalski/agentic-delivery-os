# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-415
Date: 2026-12-03
Pause Required: no
Reviewer: readiness-reviewer (adversarial DoR gate; read-only on source; zero git operations)

Inputs read together: the GitHub issue 415 body (five required behaviours, four acceptance
criteria, the delivery conventions) and its owner comment of 2026-12-03T14:15Z (the section-5
surface check); `chg-GH-415-spec.md` v1.4; `chg-GH-415-test-plan.md` v1.0; `chg-GH-415-plan.yaml`
(`plan validate` re-run: `verdict=valid`, `readyForDevelopment=true`; `lint plan`: valid);
`chg-GH-415-pm-notes.yaml`; `doc/decisions/TDR-0084-…boundary.md` (untracked, Proposed) and its
committed index row (`doc/decisions/00-index.md:115`, `:256`); `feature-install-lifecycle.md`
§3.2, §3.6, §3.7, §3.13, §4.1, §5; `scripts/install.sh`, `scripts/uninstall.sh`,
`packages/core/src/{contracts,domain}/install*.ts`, `packages/cli/src/production.ts:8250-8265`,
`packages/adapters/src/git/index.ts`, and the delivered suites the plan names as controls
(`decision-record.test.ts` re-run: 17 pass; `install-ownership-split`, `install-composition-absence`).

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

Severity counts: critical 0, major 3 (blocking), minor 7, info 3, nit 2.

## Rationale (short)

The design is sound and unusually well declared: the ticket's five required behaviours and four
acceptance criteria are each traced, the TDR-0048 contradiction is amended openly rather than
drifted from, the 22 ACs are owned by exactly one plan phase each, and the plan stages the
untracked TDR-0084, its index row and the changeset in phase 1 before any gate. Three defects
keep the gate closed, and all three are cheap to fix now and expensive later:

1. ten of the 64 test-case IDs are already used by delivered suites, so the traceability keys
   the plan, the DoD evidence and the reviewer will grep are ambiguous, and the test plan's
   uniqueness claim is false;
2. AC-22's "committed" arm and the operator-facing `source-dirty` remedy ("commit, then run
   `install` again") cannot succeed for the same artifact: a commit moves `HEAD` off the running
   commit, so the next run reports `revision-mismatch` by the spec's own rule;
3. `doc/guides/onboarding-existing-project.md` carries the documented one-liner at the frozen
   `main` URL twice and is named by none of the three artifacts, so AC-8's "the documented
   one-liner" would be true of the README and false of the guide the root AGENTS.md sends
   adopters to.

## Findings

Blocking findings are marked **blocking**; everything else is advisory.

### 1. [major] test_traceability, cross_artifact_consistency — test plan §3 "Coverage Overview" (`:84`), §5.1 index, §7 map; plan header "OWNERSHIP LEDGER" (`:80-118`) and every per-phase "TC ownership" block — **blocking**

Gap: The test plan states "A grep over `tests/` for `TC-DEF-`, `TC-SRC-`, `TC-STA-`, `TC-DEST-`,
`TC-SHELL-`, `TC-LIFE-`, `TC-CON-`, `TC-DOC-`, and `TC-GATE-` returns no file at authoring
time." That is false. Ten of this change's 64 IDs already identify delivered cases in other
suites:

| GH-415 ID | Delivered holder |
|---|---|
| `TC-SHELL-001` | `tests/checks/no-shell-dispatch.test.ts:344`; `tests/conformance/dispatch/dispatch-parity-no-shell.test.ts:52` |
| `TC-SHELL-002` | `tests/checks/no-shell-dispatch.test.ts:178` |
| `TC-SHELL-003`, `TC-SHELL-004` | `tests/conformance/dispatch/dispatch-operator-posture.test.ts:244`, `:284` |
| `TC-LIFE-001` | `tests/behaviour/daemon-lifecycle.test.ts:2` |
| `TC-LIFE-004` | `tests/behaviour/daemon-degradation.test.ts:2` |
| `TC-LIFE-005` | `tests/golden/daemon-status-matrix.test.ts:2` |
| `TC-GATE-001`, `TC-GATE-003` | `tests/checks/parity-gate-wiring.test.ts:205`, `:131` |
| `TC-GATE-002` | `tests/structure/ci-topology-pin.test.ts:88` |

The IDs are the keys of the ownership ledger, of the test plan's AC/NFR/RSK maps, of the test
plan's §10 execution log and of the per-phase `notes:` evidence `dod_check` reads. A reviewer or
`dod_check` grepping `TC-GATE-002` lands on the CI topology pin, not on this change's battery
case. The plan inherits every colliding ID in its ledger and exit criteria.
Suggested remediation target phase: test_planning, delivery_planning
Suggested fix: In the test plan, re-prefix the three colliding families (`TC-SHELL-*`,
`TC-LIFE-*`, `TC-GATE-*`), or give all nine families one change-scoped prefix (for example
`TC-GH415-*`); re-run the grep over `tests/` and `scripts/.tests/` and record the empty result
in §3. In the plan, replace every occurrence in the ledger, the per-phase ownership comments,
the exit criteria and the escalation triggers, then re-run `plan validate` and `lint plan`.

### 2. [major] ac_quality, cross_artifact_consistency, spec_completeness — spec §17 AC-22 (`:613`), §5.1.2 (`:191`), §5.1.9 (`:290`), §10 (`:434`), §11 RSK-13 (`:456`), §16.2 (`:584`), §18 (`:627`), §22 (`:656`); test plan TC-SRC-005 steps 2-4 (`:787-791`); plan phase 2 step 6 (`:755-757`) and phase 3 remedy (`:980-983`); TDR-0084 DC-2 (`:377`), DC-5 (`:393`) — **blocking**

Gap: The `source-dirty` remedy has two arms and one of them cannot succeed. AC-22 ends: "when
the edits are committed or reverted so the source is clean at X, then the same command installs
X's set and advances the group." A commit moves `HEAD` off X, so the same artifact's next
`install` fails the commit equality of the §5.1.2 order table (`:181-183`) and reports
`revision-mismatch`, the disposition whose own remedy RSK-2 names as "The operator must rebuild"
(`:445`). The same contradiction appears in: RSK-13's mitigation "committing or reverting the
edits makes the same command succeed" (`:456`); the seven remedy lines that say "commit or
revert, then run `install` again" (`:290`, `:407`, `:434`, `:584`, `:627`, `:656`); TDR-0084
"one commit or revert and a re-run of the same command" (`:377`); and TC-SRC-005, whose step 2
commits the edit, step 3 re-runs "the same command with the same artifact" and step 4 expects
"X's set ... the record group advances to X" (`:787-791`). Only the revert arm is achievable.
The coder cannot satisfy TC-SRC-005 as written, and the wrong remedy would be shipped into
`install --help`, the reference page and the guide as the answer to the ticket's "names the
command that updates them".
Suggested remediation target phase: specification, test_planning, delivery_planning
Suggested fix: In the spec, split the remedy by arm: "revert the named paths, then run `install`
again" installs X's set; "commit the named paths, then rebuild and run the new build's
`install`" installs the new commit's set. Rewrite AC-22's last clause accordingly (the revert
arm at X; the commit arm through a rebuild), and align RSK-13, §5.1.9, §10, §16.2, §18, §22.
In the test plan, give TC-SRC-005 two arms: revert → X's set, group at X; commit → the same
artifact reports `revision-mismatch` naming X and the new commit, then a rebuilt artifact
installs the new commit's set. Mirror the corrected wording in the plan's phase 2 step 6 and
phase 3 remedy bullet. The TDR is the decision advisor's to align through the PM (one sentence
in DC-2 and DC-5).

### 3. [major] plan_doc_update_coverage, spec_completeness — spec §16.1 (`:547-558`), §16.1.1 (`:576`, README row only); plan "DOC-UPDATE DECLARATION" (`:126-158`) and phase 8 scope (`:1838-1849`); test plan §2 "Current-truth pages" (`:79`), TC-DOC-002 — **blocking**

Gap: `doc/guides/onboarding-existing-project.md` is `redistributable`, is the guide the root
AGENTS.md names for new adopters, and carries the documented one-liner at the frozen public
baseline twice — `curl -fsSL https://raw.githubusercontent.com/juliusz-cwiakalski/agentic-delivery-os/main/scripts/install.sh | bash -s -- --global`
at `:85` and `:159` — plus "This clones ADOS to `~/.ados/repo/` and installs all agent and
command definitions globally" (`:87`), which the gated seed makes untrue on a managed host.
The page is named in none of the three artifacts (grep count 0 in the spec, the plan and the
test plan). AC-8 requires "the documented one-liner ... fetches the script from the same
declared default branch the clone uses, so the fetched script carries the new default"; with
the README moved to `main-tools` (plan phase 7) and this guide left at `main`, the repository
documents two one-liners, and an adopter following the guide fetches the script whose default
is the frozen baseline — the exact defect required behaviour 2 exists to remove. The plan's own
escalation trigger ("a documentation page outside the declared doc-update set") would stop
delivery at the reconciliation for a page that can be declared now.
Suggested remediation target phase: specification, delivery_planning, test_planning
Suggested fix: In the spec, add the page to §16.1 (owner: phase 7, `@doc-syncer`; `doc/guides/**`
is an admitted write root) and to §16.1.1 with two rows: stale `…/os/main/scripts/install.sh` →
`…/os/main-tools/scripts/install.sh` on `:85` and `:159`; stale "installs all agent and command
definitions globally" → "seeds the definitions only where no managed install is detected; with
a product installed, run `install`". In the plan, declare
`doc/guides/onboarding-existing-project.md` in phase 8's phase-7 list. In the test plan, add it
as a TC-DOC-002 row (the raw-URL assertion can ride TC-SHELL-004's grep once that case allows
a second file).

### 4. [minor] test_traceability — test plan §5.1 TC-DEF-007 (`:237`), §3.3 NFR-10 row (`:159`); spec §5.1.10 second paragraph (`:298`)

Gap: TC-DEF-007 is annotated "F-11 (no AC; reverse direction of F-11)". The behaviour it
proves — "a refused or failed artifact install performs no definitions write" — has no AC, and
the §17.1 Definition of Done is "the union of the 22 acceptance criteria and the NFR thresholds
with their named test cases", so this case sits outside the DoD union (NFR-10's row does not
list it).
Suggested remediation target phase: specification, test_planning
Suggested fix: Add the clause to an existing AC (AC-13's zero-write arm or AC-11) or map
TC-DEF-007 under NFR-10's row explicitly.

### 5. [minor] test_traceability — test plan TC-SRC-006 step 4 (`:820`)

Gap: "In every arm, assert the git port's commit read and path-scoped status read were each
issued exactly once per run." Arm 2 is "neither resolves" (`:813`): with no checkout there is
nothing to read, so the count is zero and the assertion is unsatisfiable in that arm.
Suggested remediation target phase: test_planning
Suggested fix: "At most once each; exactly once when a candidate checkout resolves; zero when
none does."

### 6. [minor] spec_completeness, system_spec_consistency — spec §5.1.2 order 3 (`:183`), AC-12 (`:603`), DM-6 (`:389`); `feature-install-lifecycle.md` §5 (`:328`); plan N3 (`:274-294`)

Gap: Current truth states "at install time only the delivered git read is used, and a host
without `git` is admitted and recorded `unverified`" (`:328`). The two added reads need the
`git` binary (plan N3: `rev-parse HEAD` and `status --porcelain --ignored` through the child
runner), and no artifact declares the disposition when a commit or status read cannot be
performed (no `git` on `PATH`, not a repository, a timeout). DM-6 is a closed vocabulary and
AC-12 covers only "resolves to no stable checkout", so this arm is undeclared.
Suggested remediation target phase: specification, test_planning
Suggested fix: Order 3 gains "or a commit or path-scoped status read that cannot be performed →
`unavailable`, nothing written"; the phase-8 clause for `feature-install-lifecycle.md` §5 says
the host is admitted for the binary and the definitions report `unavailable`; TC-SRC-002 gains
one arm.

### 7. [minor] cross_artifact_consistency — spec §5.1.2 order table (`:177-185`); TDR-0084 DC-2 (`:373`); NFR-3 (`:420`), DEC-6 (`:502`); plan phase 2 step 1 (`:698-716`)

Gap: TDR DC-2 resolves rung 1 "when the delivered admission read resolves it to a stable
checkout that satisfies both conditions; then the record's `sourceCheckout`", which reads as
fall-through on a failed condition and would issue both reads twice in one run, against NFR-3,
DEC-6, TC-SRC-006 and the plan's "each of the two reads is issued exactly once per run". The
spec's "resolved in this order" is silent on whether a candidate that resolves but fails
acceptance falls through, and on which outcome is reported when both rungs fail for different
reasons. The plan's reading (fall through only on non-resolution) is the only one consistent
with once-per-run, but it is the plan's, not the spec's.
Suggested remediation target phase: specification
Suggested fix: One sentence in §5.1.2: a candidate that resolves but fails either condition is
reported and the next rung is not tried; the first failing rung's outcome is reported.

### 8. [minor] ac_quality — spec AC-12 (`:603`); test plan TC-SRC-002 step 4 (`:710`)

Gap: AC-12 says "the output and the status report name the cause and the bootstrap remedy",
and TC-SRC-002 step 4 expects "the definitions group reports `unavailable`". `unavailable` is an
install disposition, never a status condition (DM-6; TDR DC-5; the plan's phase 3 says so for
`source-dirty`), and `install status` cannot see the source.
Suggested remediation target phase: specification, test_planning
Suggested fix: AC-12's status clause → "the status report names the destination's true
condition with the remedy"; drop `unavailable` from TC-SRC-002 step 4.

### 9. [minor] plan_code_area_coverage — plan finding I-1 and N3 (`:274-294`, `:382-386`); spec §16.1 (`:537`), §13 (`:475`); test plan TC-CON-005 step 1 (`:1764`)

Gap: The adapter module for the two git reads is absent from spec §16.1, which names only
`production.ts`, while §13 says "over the same adapter" and A-7 bumps `@delivery-os/adapters`.
I-1 is an acceptable declaration, but two details need one sentence each: the sibling must take
the runner by injection and reference no `execFile`-named default (the substring trips
`tests/structure/install-composition-absence.test.ts:27`), so N3's rule "every NEW
install-named module ... never a module whose text carries the spawn token" is satisfiable in
one shape only; and TC-CON-005's scan target "the git adapter" must mean the new sibling, not
the runner's own `packages/adapters/src/git/index.ts` (`:14`, `:193`).
Suggested remediation target phase: specification, test_planning
Suggested fix: Add the §16.1 row (`packages/adapters/src/git/install-source.ts`, conditional;
`index.ts` fallback) and name the sibling as TC-CON-005's scan target.

### 10. [minor] cross_artifact_consistency — plan "DECLARED TRANSIENT" (`:245-252`), phase 7 (`:1594-1603`, `:1643-1644`)

Gap: `tests/checks/install-lifecycle-docs.test.ts` is committed red in plan phase 7 by design
until `@doc-syncer` reconciles `doc/guides/local-install.md` in lifecycle phase 7. This departs
from the rule the plan itself cites (GH-413: a pin moves with the surface it pins). It is
declared, excluded from the phase's verify lines, and never observed by CI (the first push is at
phase 11), so it is acceptable as declared.
Suggested remediation target phase: delivery_planning
Suggested fix (optional): let plan phase 7 also land the guide's cadence lines so the suite is
green at its own commit; `@doc-syncer` still owns the rest of the reconciliation.

### 11. [info] decision_capture — TDR-0084 (`:4`, `:6`, `:362`, `:419`); spec DEC-12 (`:508`), Appendix A (`:681`); `doc/decisions/00-index.md:81-85`

Gap: none blocking. TDR-0084 is `Proposed` with `decision_date: null` and amends a
`Negotiable: no` constraint of a delivered record; the register keeps TDR-0044, TDR-0045 and
TDR-0048 `Proposed` after delivery, so delivering on a Proposed record is the register's
practice; the record was independently challenged (REWORK, then PASS_WITH_RISKS, corrections
applied), and no artifact treats Proposed as acceptance. The ticket's "installed from one
build" is restated as "one verified, clean revision" and recorded (Appendix A, TDR DC-6, OQ-4
resolved) — a declared decision, not silent drift. No human pause is required before delivery.
Suggested remediation target phase: none (recorded).

### 12. [info] system_spec_consistency — ticket owner comment 2026-12-03T14:15Z; spec §8.3 (`:386-390`), DM-7

Gap: none. On the lane-surface question: the owner's section-5 list names the state fold and
write transaction, the contract, state, workflow, step, brief, blockers and decisions families,
four prompts and the lifecycle guide. It does not name the install family; B7's declared
surface is "the install command and install status", and `packages/core/src/contracts/install.ts`
is that family's own contract module, not the `contract` command family. Two optional groups on
unchanged schema identifiers and two local reads do not exceed the statement.
Suggested remediation target phase: none (PM may record the reading as a pm-notes decision line
so the owner meets it at the pull request).

### 13. [info] cross_artifact_consistency — plan "GATE CONVENTION" (`:368-378`), phase 8 gate block (`:1778-1793`); pm-notes retro (`:158-168`)

Gap: none. Gate evidence is captured per phase as verify lines under
`TMPDIR=$PWD/tmp/tmpdir` with exit statuses and one-line summaries in pm-notes `notes:` and a
commit hash per phase; the aggregate runs once at lifecycle phase 9 and CI is read through
`verify gates --head`. That model does not depend on one uninterrupted state write: a
`commit.atomic-abort / state.lock.busy` on `phase complete` or `commit` is retried (the
pm-notes retro) and leaves the verify evidence intact. Adequate under the parallel-lane fence.
Suggested remediation target phase: none (optionally cite the bounded retry in the GATE
CONVENTION so an abort is never recorded as a failed gate).

### 14. [nit] cross_artifact_consistency — test plan §3.1 (`:90`, `:93`), F-roll-up (`:119`)

Gap: The AC-1 row lists TC-LIFE-006, whose index ACs are AC-2 and AC-10; the F-1 roll-up lists
TC-DEF-013, whose ACs are AC-17 and AC-18; the AC-4 row omits TC-DEF-008, TC-DEF-011,
TC-DEF-012 and TC-SHELL-011, which the index maps to AC-4. The 22/22 conclusion is unaffected.
Suggested remediation target phase: test_planning
Suggested fix: Align the rows with the index when finding 1's re-prefixing is applied.

### 15. [nit] plan_code_area_coverage — plan phase 1 scope (`:631`), "DECLARATION DISCIPLINE" (`:167-174`)

Gap: `doc/decisions/00-index.md` is declared unconditionally in phase 1 although it is
tracked and clean (its row landed in `923fbd378`). Harmless if the primitive reports it as
declared-and-unchanged.
Suggested remediation target phase: delivery_planning
Suggested fix: Mark it conditional in the phase comment.

## Judgements the PM asked for

- Plan author's open findings I-1 to I-8: none blocking. I-1 carries finding 9; I-2, I-3, I-4,
  I-5, I-7 and I-8 are correctly routed and declared; I-6 is a test-plan wording item.
- TDR-0084's declared limits and the critic-accepted risks: acceptable. A dirty source installs
  no definitions while the binary installs (reported loudly, no record advance, bounded to the
  two source directories, a revisit trigger names the workflow); an XDG host is served through
  `OPENCODE_GLOBAL_DIR` exactly as the delivered scripts already serve it; a hand-edited
  product-named definition is overwritten as the delivered shell copy already overwrites it,
  and status reports it `modified` first; the two added git reads are local and keep the
  composition guard green in the shape finding 9 names. The one remedy defect among them is
  finding 2.
- `dod_defined`: §17.1 is a clear, testable union (22 ACs plus the NFR thresholds with named
  cases); finding 2 touches one AC arm, counted under ac_quality.
- `plan_coverage`: every one of the 22 ACs and 64 cases is owned by exactly one phase (ledger
  re-counted: 1 + 23 + 11 + 6 + 13 + 5 + 0 + 5 = 64), and phases 1 to 7 declare their scope
  per phase with the TDR, its index row and the changeset staged in phase 1.

## Next remediation targets

- specification: findings 2, 3, 6, 7, 8, 9
- test_planning: findings 1, 2, 3, 4, 5, 6, 8, 9, 14
- delivery_planning: findings 1, 2, 3, 10, 15

Re-run this gate after the three artifacts are revised (iteration 2 of at most three).
