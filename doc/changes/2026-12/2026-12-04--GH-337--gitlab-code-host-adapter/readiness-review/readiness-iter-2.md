# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-337
Date: 2026-12-04
Pause Required: no

Artifact set reviewed in full: `chg-GH-337-spec.md` v1.1 (37 ACs), `chg-GH-337-test-plan.md` v1.1 (73 cases), `chg-GH-337-plan.yaml` v1.1 (7 phases; 67 distinct declared paths across 97 declarations, reproduced from the file), `chg-GH-337-pm-notes.yaml` (including its uncommitted thirteen-line addition), `doc/decisions/TDR-0085-gitlab-adapter-cli-first-provider-transport.md` (Proposed, still untracked, read from disk), the iteration-1 record, and the ticket itself, read from the tracker (open, label `change`, milestone 6, body as the brief relayed it). Every claim below was checked against the delivered source, not against an artifact's restatement of it. Where a conclusion depended on how a delivered gate behaves, I ran that gate read-only over a simulated post-phase-1 matrix and declaration (a `bun -e` script over the delivered modules; nothing written). No artifact and no source file was modified; the only write is this review.

Headline. Iteration 1's blocking findings are each genuinely addressed in the text, and three are closed (1, 5 and 6). The remediation of finding 2, however, stopped at the suites that pin the reason and classification literals. It did not follow those pins into the data files they read, and it did not look for the suites that pin the other observables this change flips: a request count, a view's key set, a page bound. The consequence is concrete. Phase 1, phase 3 and phase 5 are each not completable inside their declared scope, and the plan's load-bearing claim that every suite is green at its own commit except two declared transients is false at four further phase boundaries. One new defect sits in the case added for finding 7: it asserts a closeout outcome the delivered transaction cannot produce. None of this calls for rewriting the artifacts. It is one rule, which the plan already quotes, applied to three more phases.

Facet convention as in iteration 1: a facet is FAIL when a blocking finding lands on it; a PASS facet may carry advisories, and none of them gates this verdict.

## Facet Summary

- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Counts: 5 blocking (0 critical, 5 major); 9 minor; 3 nits; 4 informational notes. Four of the five blocking findings are iteration-1 finding 2 seen at other phases and are marked persistent; one is new.

## Blocking Findings

### 1. [major, blocking] plan_code_area_coverage, plan_coverage - plan phase 1 (`chg-GH-337-plan.yaml:742-775` scope; `:686-687` verify; `:731-734` exit criteria; `:1476` and `:1485` phase-5 declarations); test plan section 6.3 (`chg-GH-337-test-plan.md:2512`)

Gap: phase 1 cannot be completed inside its declared scope. Three delivered data files that phase 1's own verify line reads are declared only in phase 5.

- `tests/fixtures/providers/conformance/families/accounting.json`. The plan says the `workflow-state-mismatch` gap-reason pins "move here" (`:593-600`), but both pins read a data cell, not a literal. `tests/conformance/tracker-taxonomy.test.ts:639-644` asserts `accounting.providers.gitlab["workflow-state-mismatch"].gapReason`; `tests/conformance/family-classification.test.ts:255-264` asserts the same cell through its gap-backed list. The cell still reads `adapter-not-implemented`. Both suites are in phase 1's verify line (`:686`). The file is declared in phase 5 only, and the plan's own trigger (`:398`) stops a delivery phase that edits it.
- `tests/fixtures/providers/conformance/parity/observation-record.json` and `adjudication.json`, both under the folder declared in phase 5 only (`:1485`). `tests/conformance/parity-gate.test.ts`, which phase 1 runs at `:687`, asserts `clean(gate())` seventeen times over the shipped matrix plus the committed observation record (`:73-80`), and asserts that the adjudication record equals the computed intersections (`:458-463`; `intersectionPairs` is computed from the declaration, `:112-124`).

I did not infer the gate's answer. With the GitLab column set to three `same-as-reference` writes and five `plan-restriction` gaps, and the registration's declaration set to the same five/five posture, the delivered `parityViolations` over the committed observation record returns 18 violations, all `observed-contradiction`, six per newly supported operation ("...: missing observation"). The control on today's tree is 0, and the three clauses AC-F1-3 names are 0. The delivered `familyAccountingViolations` over the same simulated declaration and the committed accounting returns one violation: "gitlab/workflow-state-mismatch: gap reason adapter-not-implemented differs from plan-restriction".

So at phase 1's commit the verify lines `:686-687` are red unless phase 1 edits three paths it does not declare, against the plan's own discipline (`:210-211`). The two artifacts also disagree: the test plan already ties the observation record to a phase-1 case (section 6.3: "including the three new `same-as-reference` writes | TC-GLB-CAP-005").

Suggested remediation target phase: delivery_planning
Suggested fix: declare the three files in phase 1 with the exact cells phase 1 flips (one `gapReason`; three new GitLab observation pairs; three new intersection entries), leaving the rest of the re-derivation to phase 5, and add to phase 1's exit criteria that both delivered validators report nothing over the committed data.

### 2. [major, blocking] plan_code_area_coverage, cross_artifact_consistency - plan phase 3 (`chg-GH-337-plan.yaml:1094-1099` read-only claim; `:1103` verify; `:1131-1142` scope)

Gap: phase 3's read parity invalidates two delivered suites it does not declare. For one of them the plan asserts the opposite of what the source shows and runs it in its own verify line.

- `tests/behaviour/providers/gitlab-trap.test.ts`, TC-GITLAB-001 (`:120-155`). Three tests build a single-route fixture transport around `readDeliveryRequest` (`:120-123`), pin threads taken from the `review_threads` body field (`:132-135`), and pin the view's exact key set without `title` (`:141-143`); both fixture merge requests carry a `title`. F-4 and AC-F4-1 make the read issue a second request against the discussion surface and populate the optional title, and `createFixtureTransport` throws on any un-routed request (`tests/behaviour/providers/support.ts:143-145`). All three tests therefore go red at phase 3's commit. The plan calls the file a read-only control whose "existing entries stay green" (`:1094-1096`) and runs it at `:1103`; it is declared in phase 4 only (`:1278`). The test plan's TC-GLB-READ-002 evidence expects "the unchanged trap verdicts" from this same suite (`chg-GH-337-test-plan.md:1158`).
- `tests/behaviour/providers/provider-credentials.test.ts`, TC-CRED-001, GitLab arm (`:86-105`, `:134-147`). The same single-route transport, plus `expect(recording.references).toEqual([declaredReference(...)])`, which pins exactly one credential resolution. Two requests, under the spec's "resolved through the injected port on every request" (`chg-GH-337-spec.md:310`), break both assertions. The file is in no phase's scope and no verify line, so its failure surfaces first at lifecycle phase 9.
- At risk and undeclared: `tests/behaviour/closeout-request.test.ts:14-28` calls `normalizeMergeRequest(payload, context)` directly; whether it survives depends on a signature phase 3 is free to change.

Suggested remediation target phase: delivery_planning
Suggested fix: declare both suites in phase 3 as ordinary scope entries naming the arms to re-point (a discussion route beside the merge-request route; a two-resolution expectation), name the third as a read-only control or declare it, and delete the sentence "existing entries stay green".

### 3. [major, blocking] plan_code_area_coverage, cross_artifact_consistency - plan phase 5 (`chg-GH-337-plan.yaml:1463-1486` scope; `:1350-1355` catalog extension) versus test plan TC-GLB-CONF-011 (`chg-GH-337-test-plan.md:2266`, `:2284`) and its section 7 row (`:2567`)

Gap: phase 5 cannot complete TC-GLB-CONF-011 inside its scope. Extending `tests/fixtures/providers/traps/gitlab.traps.json` (phase 5) requires editing `tests/behaviour/providers/gitlab-trap.test.ts` in the same commit. The harness fails an entry that has no assertion and an assertion that has no entry (`tests/behaviour/providers/trap-harness.ts:98-116`, `:132-140`), and the suite pins the exact eight-name list (`gitlab-trap.test.ts:343-354`). The test plan's case names the file as extended and runs it in its own evidence command; the automation table two sections later omits it, and the plan, which follows that table, declares the file in phase 4 only (`:1278`). Neither ordering escapes: assertions cannot precede entries in phase 4, and entries cannot precede assertions in phase 5.

Suggested remediation target phase: delivery_planning
Suggested fix: declare `tests/behaviour/providers/gitlab-trap.test.ts` in phase 5 beside the catalog, add it to phase 5's verify lines, and repair the section 7 row so it matches section 5.2.

### 4. [major, blocking; persistent, iteration-1 finding 2] plan_coverage, cross_artifact_consistency - plan header, "DECLARED TRANSIENT" (`chg-GH-337-plan.yaml:293-316`)

Gap: "Every other suite is green at its own commit EXCEPT THE TWO DECLARED TRANSIENTS" (`:311-316`) is still false. The set was completed for the reason and classification literals and not for the other values this change flips, so four undeclared red windows remain.

- Phase 1's commit until phase 5's: `tests/structure/conformance-family-accounting.test.ts:95` asserts the validator is empty over the committed accounting; from phase 1 it reports the gap-reason mismatch reproduced under finding 1. The suite is declared and run in phase 5 only. Finding 1's fix removes this window.
- Phase 3's commit until lifecycle phase 9: `provider-credentials.test.ts` (finding 2).
- Phase 4's commit until phase 5's: `tests/conformance/tracker-taxonomy.test.ts:665-675` pins that the GitLab pipeline read declares no bound and sends no `per_page=`, and `:688` pins the committed observation at `bound=none;count=absent`; `tests/conformance/family-classification.test.ts:233-241` pins the recorded pagination arm at `bound` "none" with exactly one request. AC-F5-3 and RSK-4 make the listing a declared bounded page with one job listing per pipeline, and spec section 8.4.1 re-evidences the register value to `bound=declared; count=absent`. Neither suite is declared or run in phase 4.
- Phase 3's commit until phase 5's: the accounting cells, the register entry and the prose of the three `GL339-*` trap entries still describe status-less GitLab failures after phase 3 has closed that difference, and the two suites must meanwhile carry assertions that contradict the data they read.

The plan's own trigger (`:403`) turns each of these into a stop-and-report at the very boundary it forbids.

Suggested remediation target phase: delivery_planning
Suggested fix for findings 1 to 4: apply the rule the plan already quotes from spec section 18 (`:76-82`) to every phase, not only to phase 1: a capability lands with its conformance projection. Concretely, phase 3 also re-derives the three failure-identity family cells, the register class, the observation value and the three trap entries; phase 4 also moves the pagination fixture, the observation value and the register value and runs the two conformance suites. In each phase, grep the tree for the value the phase flips and for the observables around it (the request count, the view's key set, the page bound), then declare every suite and data file that reads it. Then restate the header claim from what the greps found.

### 5. [major, blocking] ac_quality, test_traceability, system_spec_consistency - spec AC-F7-5 (`chg-GH-337-spec.md:514`), section 8.5 (`:332`), Appendix A closeout row (`:642`); test plan TC-GLB-THREAD-006 steps 3 and 4 (`chg-GH-337-test-plan.md:1967-1968`); plan phase 1 exit criteria (`:724-730`) and phase 7 anchor (`:1696-1699`)

Gap: the artifacts state the wrong transaction outcome when the provider refuses the thread write. Closeout records a refused write as a failed step, stops that step group and returns `closeout.write.failed` (`packages/core/src/domain/closeout.ts:3087-3118`, `:3193-3198`); the delivered TC-CLOSE-040 pins exit code 2 for exactly this input (`tests/behaviour/closeout-integration.test.ts:139-151`). The step carries only its outcome, and the ledger record carries only the provider's code (`closeout.ts:2020-2042`). Therefore:

- TC-GLB-THREAD-006 step 4 ("with the thread step successful or refused, the gaps still skip ... and the run reports success (`exitCode` 0)") is false for the refused arm and cannot pass against the production runtime the case itself mandates;
- step 3 ("the step reports the provider's typed refusal with its code and detail") names a surface the step does not carry;
- AC-F7-5's closing clause ("... so the transaction keeps its documented exit 0") holds only when the thread step succeeds or is not composed;
- section 8.5's "It does not report a failed step for an operation the declaration supports" contradicts the delivered consumer, and the Appendix A and phase-7 wording would reconcile `feature-closeout.md:574` into a sentence that hides a user-visible change: a GitLab-supplied closeout whose thread write the provider refuses now exits non-zero where it previously skipped the step at exit 0.

Suggested remediation target phase: specification, with test_planning and the plan's phase-7 text
Suggested fix: state in AC-F7-5, section 8.5 and the Appendix A closeout row that a refused thread write is a failed step (`closeout.write.failed`, non-zero exit, the class a refused GitHub thread write already has) and that exit 0 is the outcome for the remaining declared gaps when the thread step succeeds or is not composed. Re-point TC-GLB-THREAD-006 step 3 at the ledger record's code, restrict step 4 to the success arm, and add the refused arm as `closeout.write.failed`.

## Iteration-1 Dispositions

| # | Iteration-1 finding | Disposition | Where it stands |
|---|---|---|---|
| 1 | Unobservable truncation signal (critical) | Closed | The page-fullness rule is restated consistently in DM-6, section 8.4.3, AC-F4-3, AC-F4-4, F-4, the KPI, RSK-6, DEC-5, section 21 and Appendix D; AC-F2-4 lost "page counts"; TC-GLB-READ-005's arms are inverted correctly and are non-vacuous; no restatement of the outgoing signal survives in any artifact. One new advisory: minor 6. |
| 2 | Incomplete transient set (major) | Open; persistent | The five suites are declared, but their data is not (finding 1), the set is still incomplete (findings 2 to 4), and the phase 3 claim about `gitlab-trap.test.ts` is false. |
| 3 | Phase 5 fixture scope (major) | Closed | `tests/fixtures/providers/gitlab` is declared in phase 5 and the three family fixtures are named. The validator mechanics are satisfiable: `covered` needs a resolving fixture, existing catalog entries and a supported operation, and the pagination cell must stay recorded because `covered` for that family needs a reported count (`tests/conformance/support/fixtures.ts:163-174`). |
| 4 | Documentation-pin layer (major) | Partly closed | `operation-count-pages.test.ts` is in phase 7's scope and input; the probe-row constraint is in phase 7's obligation; the monorepo and closeout anchors are named. Residuals: minors 8 and 9. |
| 5 | Unperformable live-evidence claim (major) | Closed | Spec OQ-1, section 7.2, section 18, Appendix E and RSK-11, the plan's header and `doneArtifacts`, and test plan GAP-T4 and TQ-5 all state the boundary and name EC-5; nothing claims a live run. Routing: note 19. |
| 6 | `write-comment` reason (major) | Closed | All five gaps are `plan-restriction` with their anchors in F-1, DM-10, section 8.4.1, DEC-1 and AC-F1-2, and in TC-GLB-CAP-002 and TC-GLB-CONF-005. |
| 7 | Unwired closeout consumer (major) | Partly closed | DEC-9, AC-F7-5, the narrowed NG-7, `packages/cli/src/edge.ts` in phase 1 and the declared fixture and suite are in place; TC-GLB-THREAD-006 has success, refusal, exit and mutation arms and an anti-vacuity check. Its refused arm and the spec text behind it are wrong: finding 5. |
| 8, 10, 12 | Advisories and nit | Closed | The gap-reason vocabulary row is in Appendix A; DM-1 and AC-F1-2 state declared prose; section 16 names the `github` comment correction. |
| 9 | Disclosed residuals (a) and (b) | Judged not blocking | Minors 13 and 14. |

## Minor Findings (non-blocking; none gates this verdict alone)

### 6. [minor] decision_capture, system_spec_consistency - spec DM-6 (`chg-GH-337-spec.md:273`), DEC-5 (`:428`), RSK-6 (`:374`), F-4 (`:150`)

Gap: the page-fullness rule is deliberately stricter than the reference, and the spec does not say so. The reference reads `reviewThreads(first: 100)` with no page information and presents a silently partial thread set as the request's threads (`packages/adapters/src/github/client.ts:226`); GitLab will fail the read on a full page. On `read-delivery-request` that is a result-class divergence the parity column does not name, in a change whose ticket asks for the same result classes. Two residuals are also unrecorded: a complete page that is exactly full always fails, and a request with more discussions than the provider's maximum page is unreadable, so RSK-6's "the caller's recourse is to raise the declared page bound" has a ceiling.

Suggested remediation target phase: specification
Suggested fix: state the asymmetry as documented adapter behaviour, as the squash composition rule is stated, or make it the residual difference that retains `failure-classification`; TC-GLB-CONF-004 step 2 already allows "a residual difference in a read arm that this change does not close". Record the two residuals in RSK-6.

### 7. [minor] spec_completeness - spec F-5 (`:152`), AC-F5-1 (`:492`), AC-F5-3 (`:494`), RSK-4 (`:372`)

Gap: the pipeline listing is a bounded page with no count and no follow-up page, and the spec does not say what a full listing page does. AC-F5-1 promises "every pipeline the provider reports", while a commit with more pipelines than the declared bound receives the first page with no signal. That is the shape of risk RSK-6 names for discussions, unaddressed for pipelines, where a hidden failed pipeline would read as a green check.

Suggested remediation target phase: specification
Suggested fix: decide and state the full-page outcome for the listing, failing the read as discussions do or an explicit accepted truncation with a recorded residual, and word AC-F5-1 to match.

### 8. [minor] plan_doc_update_coverage - plan phase 7 scope (`chg-GH-337-plan.yaml:1797-1806`); spec section 18 (`chg-GH-337-spec.md:574`)

Gap: three overview pages state the outgoing posture in four sentences and appear in no phase and no Appendix A row: `doc/overview/tech-stack.md:59` and `:174`, `doc/overview/architecture-overview.md:107`, `doc/overview/glossary.md:162`. No suite pins them, so nothing fails and they drift silently, against section 18's "names every page that states the old posture". The doc-syncer's own scope includes `doc/overview/**`, so an undirected edit lands as scope drift at lifecycle phase 7.

Suggested remediation target phase: delivery_planning
Suggested fix: add the three paths to phase 7's scope and one Appendix A row. It costs three lines in the reopen that findings 1 to 4 already require.

### 9. [minor] plan_doc_update_coverage - plan phase 6 (`:1536-1556`) and phase 7 (`:1656-1680`); `tests/checks/operation-count-pages.test.ts:53-152`; `tests/structure/reference-behavior.test.ts:110-139`, `:325-345`

Gap: three collisions remain in the documentation-pin layer the remediation declares.

- `seeds.narrative` requires the seeds page's line 21 to carry the literal `adapter-not-implemented`. Today that literal sits on line 21 only inside the stale GitLab clause. A phase 6 row that registers the bare literal as the seeds page's stale phrase can therefore never pass, because Jira's `write-comment` keeps it (`feature-provider-client-seeds.md:70-71`).
- `operation-count-pages.test.ts` also line-pins `nonfunctional.md:355` and `:358` and `architecture-overview.md:107` and `:127`; the phase 7 obligation names only the seeds page's five lines.
- In `feature-adapter-reference-behavior.md`, the first table of the transport section must keep its exact three-column header and ten rows, and the hosts table must remain the first table with its header. A GitLab column, extra rows, or a GitLab hosts table with the same header fails a suite no phase may edit.

Suggested remediation target phase: delivery_planning
Suggested fix: require sentence-level stale phrases in phase 6 and say that the reason literal survives for Jira; add the two missing pin locations and the two table constraints to phase 7's obligation list.

### 10. [minor] cross_artifact_consistency - test plan section 7.1 (`chg-GH-337-test-plan.md:2576-2597`), section 7 (`:2558`, `:2567`), section 1.2 (`:106`), TC-GLB-CONF-003 (`:2059`), TQ-6 (`:2647`); plan J-6 (`chg-GH-337-plan.yaml:369-373`)

Gap: the test plan's own register did not move with v1.1. Section 7.1, which says "a path appears in exactly one list", omits five paths the plan now declares as updated: `tracker-taxonomy`, `family-classification`, `closeout-milestone-sync`, `operation-count-pages` and `gitlab-trap`. Section 7 places TC-GLB-THREAD-005 in the phase 1 thread suite, while plan J-2 and section 5.2 place it in phase 3. Section 1.2 still says only the rendering of gap reasons is asserted, against TC-GLB-THREAD-006. TC-GLB-CONF-003's expected outcome hard-codes "the five retained classes" while TC-GLB-CONF-004 requires both the keep and the drop arm to be provable. TQ-6 says the plan fixes the page-size literal and J-6 says the Coder does, while `SPECNUM-TP` treats it as a declared constant that no artifact states.

Suggested remediation target phase: test_planning

### 11. [minor] plan_coverage - plan ownership ledger phase 2 (`chg-GH-337-plan.yaml:154`), phase 2 scope (`:805`), phase 3 scope (`:1019`); spec AC-F2-4 (`chg-GH-337-spec.md:468`); TC-GLB-TRAN-008

Gap: AC-F2-4 is recorded as completed in phase 2, but two of the classes it enumerates exist only from phase 3: the read's explicit-404 promotion and its structured status are DM-5's read arms. At phase 2's commit the route table can show those classes on writes only, so the cross-transport proof of 404 promotion is not complete when the ledger says it is.

Suggested remediation target phase: delivery_planning
Suggested fix: record AC-F2-4 as completed in phase 3 and require the route table to carry the four read arms explicitly.

### 12. [minor] plan_coverage - plan phase 5 re-adjudication comment (`chg-GH-337-plan.yaml:1315-1324`); TC-GLB-CONF-004

Gap: the comment states the drop of `failure-classification` as fact. By the delivered gate the drop is consistent only if the observation record is regenerated so that the dimension agrees on `read-delivery-request`. Today the reference side is `not-observable` and GitLab's is `observed`, which the gate counts as a difference. Simulated with the class dropped and the record as delivered, the gate returns `observed-contradiction: failure-classification differs but is absent from the entry class set`. The spec's retention rule already allows the keep arm; the plan's comment does not.

Suggested remediation target phase: delivery_planning
Suggested fix: state both arms in the phase 5 comment and let the regenerated evidence decide.

### 13. [minor] spec_completeness - spec Appendix A monorepo row (`chg-GH-337-spec.md:644`); residual (a) disclosed by the remediation

Gap: the row covers only the confinement narrative. "GitLab reads only" at `feature-monorepo-scaffold-toolchain.md:19` and `:239` is named only in the plan's phase 7 input (`chg-GH-337-plan.yaml:1703-1711`). Judgement: not blocking. The page is in phase 7's scope, both sentences are in phase 7's exit criteria (`:1774-1776`), and the compensation is explicit and reviewable. The residual cost is that TC-GLB-DOC-001 keys its manual row on Appendix A, the one place a reader would miss them.

Suggested remediation target phase: specification, one clause, with the finding 5 reopen

### 14. [minor] system_spec_consistency - spec Appendix B item 10 (`chg-GH-337-spec.md:661`) versus NG-7 (`:124`) and DEC-9 (`:432`); residual (b) disclosed by the remediation

Gap: item 10 is labelled "binding on the plan" and still reads "the closeout plan ... not migrated onto new GitLab writes", against the narrowed NG-7 and DEC-9. Judgement: not blocking. The governing statement is unambiguous in four other places (NG-7, section 7.2, DEC-9, section 16), the plan's phase 1 comment records the narrowed reading (`chg-GH-337-plan.yaml:502-510`), and the behaviour is pinned by TC-GLB-THREAD-006. The residual cost is one reviewer question.

Suggested remediation target phase: specification, one clause

## Nits

### 15. [nit] cross_artifact_consistency - plan verify lines `chg-GH-337-plan.yaml:690-691`, `:948-949`, `:1106-1107`, `:1240-1241`, `:1430-1431`, `:1598-1599`; header `:35-36`; trigger `:412`

Gap: `pnpm lint` and `pnpm format:check` carry no `TMPDIR=$PWD/tmp/tmpdir` prefix in any phase, while the v1.1 header says every recorded gate command keeps it, the ticket's delivery conventions require it in pm-notes, and the plan's own trigger stops a gate command recorded without it. Carried from v1.0 and missed in iteration 1.

Suggested remediation target phase: delivery_planning

### 16. [nit] ac_quality - spec AC-F4-4 (`chg-GH-337-spec.md:486`)

Gap: the criterion links NFR-6, but it asserts a read failure and two absent optionals, not an evidence bound.

Suggested remediation target phase: specification

### 17. [nit] plan_coverage - plan trigger (`chg-GH-337-plan.yaml:398`)

Gap: the trigger stops "a trap entry hand-written instead of derived from its fixture", but the catalog is hand-authored data (`gitlab.traps.json:3` carries `provenance: hand-authored-synthetic`). Read literally, it stops phase 5's legitimate work.

Suggested remediation target phase: delivery_planning

## Informational

### 18. Verified and cleared this iteration

- The ledger is sound and was reproduced mechanically: 37 AC rows, distinct, each Given/When/Then and linked; 37 rows in test plan section 3.1, all Covered; 73 cases in section 5.1 and section 5.2, one to one; every case's Related IDs equal its index row; every AC has at least one case; the plan's ledger names 73 distinct cases, each once.
- The declared paths reproduce: 7 phases, 97 declarations, 67 distinct, each either present in the tree or a declared new file. Every path v1.1 adds exists.
- TC-GLB-READ-005 is inverted correctly: shorter succeeds, equal fails, longer fails, no count is read, and two mutation arms exist.
- `tests/checks/parity-gate-wiring.test.ts`, `tests/behaviour/closeout-bounds.test.ts`, `tests/types/provider-views.type-test.ts` and `tests/structure/closeout-contract.test.ts` read the flipped declaration and stay green. `GITLAB_CLOSEOUT_CAPABILITIES` has one consumer, which phase 1 declares. No delivered test pins the GitLab posture on the overview pages.
- Spec evidence rows E-27 to E-31 were re-read against the source and are accurate.

### 19. Decision routing

The split of the ticket's acceptance criterion, an offline proof here and a live run owed by M3 EC-5, is a `change` decision. It is recorded in pm-notes OQ-1 and in spec OQ-1 and Appendix E, and it does not pause the workflow: the work is needed under either reading of the criterion, nothing false is claimed, and the pull request is where the owner accepts or rejects it. The ticket's own channel for a non-blocking delivery question with a default is issue #342. It has no comments, and the split is not there. Posting it there before delivery would put the default on record where the ticket says such questions live.

### 20. TDR-0085

Unchanged from iteration 1's note: Proposed, untracked, authored after the decision-advisor seat reported its limit, with no critic pass. No delivered suite requires one for this record. Phase 1 declares it, and its index row is already committed.

### 21. Branch state

HEAD `f9eff59f9`, 7 ahead of and 0 behind `main-tools`. pm-notes carries an uncommitted thirteen-line informational note; TDR-0085 is untracked. No delivered suite catches the dangling index row; phase 1's declaration is what lands the record.

## What would flip this to READY

Three phases reopen. `delivery` is not among them.

1. **delivery_planning** - findings 1, 2, 3 and 4, the phase 7 half of finding 5, and minors 8, 9, 11 and 12, which cost a few lines each in the same pass.
2. **test_planning** - finding 5's steps 3 and 4, and minor 10.
3. **specification** - finding 5 only, in three clauses, with minors 6, 7, 13 and 14 if the author is there anyway.

This is iteration 2 of 3. The one thing that makes the next iteration the last is stated under finding 4: derive each phase's pin set from the tree, per flipped value, instead of from the files the phase edits.
