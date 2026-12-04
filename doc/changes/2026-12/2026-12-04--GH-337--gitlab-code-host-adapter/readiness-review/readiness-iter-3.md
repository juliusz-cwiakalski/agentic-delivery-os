# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-337
Date: 2026-12-04
Pause Required: no

Artifact set reviewed: `chg-GH-337-spec.md` v1.2 (37 ACs), `chg-GH-337-test-plan.md` v1.3 (73 cases), `chg-GH-337-plan.yaml` v1.2 (7 phases; 78 distinct declared paths across 135 declarations, reproduced from the file), `chg-GH-337-pm-notes.yaml`, the iteration-1 and iteration-2 records, `doc/decisions/TDR-0085-gitlab-adapter-cli-first-provider-transport.md` (Proposed, still untracked), and the ticket read from the tracker (open, label `change`, milestone 6): its body and its three comments, one of which is an owner direction neither earlier record cites (finding 2).

Method. Every claim below was checked against the delivered tree at HEAD `cdbc7ce6c`, not against an artifact's restatement of it. I re-ran the phase-1 simulation myself over the delivered gate modules, built an import-and-read census over all 1,693 suites to test the two-transient claim, diffed the plan's ownership ledger against the test plan mechanically, confirmed the closeout transaction in source, and ran the product's own read-only validators (`plan validate`: valid, `readyForDevelopment=true`; `lint plan`: valid; pm-notes `lint`: conforms). No artifact and no source file was modified; my scratch lives under the git-ignored `tmp/`.

Headline. All five iteration-2 blockers are closed and I could reproduce each closure from source. The reader census the plan v1.2 rests on holds under an independent census: every suite and data file that reads a value a phase flips is declared in the phase that flips it, and the only red windows left are the two declared transients. What remains is small and none of it gates: one test-plan step introduced by the post-iteration-2 amendment has no host suite, the decision record's rationale for deferring the live run overlooks the owner's own direction on the ticket, the plan misstates how `plan diff` treats an untouched conditional declaration, and the test plan's own register still lags the plan. Nothing here needs a human decision before delivery starts, and nothing is a stalemate.

Facet convention as before: a facet is FAIL when a blocking finding lands on it; a PASS facet may carry advisories.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 0 critical; 0 major-blocking; 4 minor; 5 nits; 6 informational notes.

## Blocking Findings

None.

## Iteration-2 Dispositions

| # | Iteration-2 finding | Disposition | Evidence |
|---|---|---|---|
| 1 | Phase 1 could not complete: three conformance data files declared only in phase 5 | Closed | Reproduced over the delivered gate. With the phase-1 declaration and column over the committed data, `parityViolations` returns 23 violations (18 `observed-contradiction` "missing observation" plus 5 `declaration-agreement` on the unmoved reasons) and `familyAccountingViolations` returns 1. With the three observation pairs, three intersections and the one `gapReason` cell as phase 1 prescribes: 0 and 0, and the adjudication is total over eight computed intersections. All three files are phase-1 scope entries (`chg-GH-337-plan.yaml:1307`, `:1309`, `:1310`); the exit criteria require both validators empty (`:1235-1245`). `mock-conformance.test.ts` is unconditional in scope (`:1302`) and in the verify line (`:1209`); its four GitLab pins are as the plan states (`tests/conformance/mock-conformance.test.ts:714-723`, `:888-900`, `:1156-1177`, `:1298-1313`). |
| 2 | Phase 3 could not complete: `gitlab-trap` and `provider-credentials` undeclared | Closed | Both are phase-3 scope entries (`:1875`, `:1876`) and both run in its verify line (`:1816`); `closeout-request.test.ts` is conditional and run (`:1871`, `:1696-1702`). The source matches: single-route transports at `gitlab-trap.test.ts:122-155` and `provider-credentials.test.ts:134-148`, one-resolution pin at `:192`. "Existing entries stay green" is withdrawn (`:1672-1674`). |
| 3 | Phase 5 could not pass TC-GLB-CONF-011 | Closed | `tests/behaviour/providers/gitlab-trap.test.ts` is in phase-5 scope (`:2368`) and in its verify line (`:2321`), with the harness reason stated (`:2237-2243`). The test plan's section 7 row for the case still omits the suite (finding 4). |
| 4 | "Exactly two transients" was false | Closed; re-derived independently | Of 1,693 suites, every suite whose import closure reaches the capability declaration is in phase 1's verify line except T1. No suite outside every verify line pins a GitLab reason, posture, tenant, trap, accounting or observation value. T2 is the only documentation pin the reconciliation invalidates: no existing doc-conformance row mentions GitLab, and the other readers of the ten pages (identity-docs, namespace-*, delivery-vocabulary, error-table-sync) pin phrases the reconciliation does not touch. W5, W8 and W9 are confirmed in source; W6 and W7 are prospective, since both suites are new, and are accepted. Both transients are excluded from every delivery verify line. |
| 5 | TC-GLB-THREAD-006 asserted an outcome closeout cannot produce | Closed | AC-F7-5 (`chg-GH-337-spec.md:515`), section 8.5 (`:333`), the Appendix A closeout row (`:643`), F-8, RSK-13 and DEC-9 agree with `packages/core/src/domain/closeout.ts:3087-3118`, `:3193-3198` and the delivered TC-CLOSE-040 (`closeout-integration.test.ts:139-151`). TC-GLB-THREAD-006 steps 3 to 5 (`chg-GH-337-test-plan.md:1967-1969`) assert the ledger record's provider code, exit 0 on the success arm and exit 2 on the refused arm. One wording nit survives (nit 8). |
| 6 | Page-fullness asymmetry undocumented | Closed | F-4 (`:150`) states it; RSK-6 (`:375`) carries both residuals. |
| 7 | Pipeline full-page rule | Closed | AC-F5-1 (`:493`), F-5, API-4, DEC-6 (`:430`), RSK-4 (`:373`); TC-GLB-PIPE-001 steps 6 to 10 (`chg-GH-337-test-plan.md:1330-1334`). |
| 8 | Three overview pages | Closed | Phase 7 scope (`chg-GH-337-plan.yaml:2857-2859`) and the Appendix A row (`chg-GH-337-spec.md:646`). Anchors verified on the tree: tech-stack 59 and 174, architecture-overview 107 and 127, glossary 162. |
| 9 | Documentation-pin layer | Closed | Sentence-level stale phrases (`:393-402`, `:2453-2476`), the nonfunctional and architecture-overview pins (`:408-417`, `:2708-2733`), six reference-behavior constraints (`:2627-2666`). |
| 10 | Test-plan register drift | Partly persists | Finding 4. |
| 11 | AC-F2-4 ownership | Closed | Phase 3 owns it (`:216-220`); the four read arms are explicit (`:1711-1717`). |
| 12 | Keep and drop arms | Closed | Both arms in phase 3 (`:1749-1765`) and phase 5 (`:2181-2202`). |
| 13, 14 | Monorepo sentences; Appendix B item 10 | Closed | `chg-GH-337-spec.md:645`, `:663`. |
| 15 | `TMPDIR` prefix | Closed | All 76 verify lines carry it, `pnpm lint` and `pnpm format:check` included. |
| 16 | AC-F4-4 link | Closed | `:487` links NFR-4 and RSK-6. |
| 17 | Trap trigger wording | Closed | `chg-GH-337-plan.yaml:828`. |

## Minor Findings (non-blocking)

### 1. [minor] cross_artifact_consistency, test_traceability - test plan TC-GLB-GATE-003 step 4 (`chg-GH-337-test-plan.md:2398`), its section 4.3 row (`:383`) and section 7 row (`:2589`); plan phase 6 (`chg-GH-337-plan.yaml:2425-2431`)

Gap: the v1.3 amendment fixed one contradiction and introduced another. Step 4 now demands a mutation in which "credential material inlined as a literal" fails "naming the file and the literal's location". No delivered check does that: `scripts/checks/secret-read-boundary.ts` reports ambient reads only, and nothing scans adapter source for credential literals. The case's own target is "unedited control", the section 7 row says "Existing - No Change", and the plan says "no GitLab-specific arm is added to this suite". So the arm cannot run under the declared plan. It does not strand an AC: AC-F2-3 maps to six cases and NFR-3 to four, and the ambient-read half of step 4 is delivered by the suite in all three provider subpaths. Same shape as iteration-1 advisory 11, hence minor.

Suggested remediation target phase: test_planning
Suggested fix: restrict step 4's mutation to the ambient read, state the no-literal property as a review-time check in section 3.6, and drop the literal clause from the section 4.3 row.

### 2. [minor] decision_capture, spec_completeness - spec OQ-1 (`chg-GH-337-spec.md:417`), Appendix E (`:689-695`); pm-notes OQ-1 (`chg-GH-337-pm-notes.yaml:195-215`)

Gap: the owner's comment on the ticket of 2026-11-27 ("Order") directs that "the real end-to-end run named in the acceptance criterion is shown on a neutral test repository and is recorded on the pull request with no account figures; the lane itself proves the behaviour with an injected transport". No artifact cites it, and pm-notes justifies the deferral by saying "the alternative reading is not better supported by the owner's own material", which this comment is. I verified the deferral's factual basis again: `createGitLabClient` is constructed only by the conformance builder, so the lane cannot perform the run. I judge this not a pause: the ticket routes non-blocking delivery questions to #342 with defaults, the M3 blueprint places real deliveries in EC-5 (`doc/planning/oss-tooling/milestones/m3/README.md:54-57`), and the work is identical under either answer.

Suggested remediation target phase: specification (one clause), with a PM action that needs no reopen
Suggested fix: post the question with its default on #342 before the pull request (it has no comments today), correct the pm-notes rationale, and have OQ-1 name the owner's direction, why it cannot be met here, and the "neutral test repository, no account figures" constraint the EC-5 run inherits.

### 3. [minor] cross_artifact_consistency - plan header (`chg-GH-337-plan.yaml:259-262`, `:299-301`) and phase 7 verdict (`:2761-2766`) against the delivered gate

Gap: "An untouched conditional file is an `undeclared-missing` observation in `plan diff`, never a failure" is false. `packages/core/src/domain/plan-diff.ts:66-79` records an `undeclared-missing` finding for every declared file absent from the diff and answers `findings`; `packages/cli/src/commands/plan.ts:162-171` maps that to exit 1. Simulated over this plan with a clean delivery and only the two likely-untouched conditionals (`placeholders.json`, `doc/decisions/00-index.md`): verdict `findings`, two findings. Not blocking: no lifecycle gate consumes `plan diff`, and `commit-staging.ts` never fails an untouched declaration. This is the plan's residual (c); the conditional device itself is sound.

Suggested remediation target phase: delivery_planning
Suggested fix: say that the phase-7 verdict expects `undeclared-missing` findings on conditional declarations and that the PM records them as accepted; delete "never a failure".

### 4. [minor; persistent, iteration-2 minor 10] cross_artifact_consistency - test plan sections 7 and 7.1 (`chg-GH-337-test-plan.md:2562-2622`)

Gap: the register still trails the plan. Four plan-declared updates are absent from "Updated": `tests/behaviour/providers/provider-credentials.test.ts` (phase 3), `tests/structure/adapter-operation-consumers.test.ts` and `tests/structure/closeout-milestone-contract.test.ts` (phase 1), and the conditional `tests/behaviour/closeout-request.test.ts`. `tests/structure/subpaths.test.ts` is labelled "(extended)" at `:2587` though no phase declares it. The TC-GLB-CONF-011 row (`:2586`) still omits `gitlab-trap.test.ts`, which iteration-2 finding 3 asked to repair. "The seven pages of spec Appendix A" at `:2445` and `:2591` is ten since spec v1.2.

Suggested remediation target phase: test_planning

## Nits

### 5. [nit] cross_artifact_consistency - plan phase 4 exit criteria (`chg-GH-337-plan.yaml:2086-2091`)

Gap: "The test plan names no dedicated arm for this clause" is stale; TC-GLB-PIPE-001 steps 6 to 10 carry the arms. The plan's residual (a), a Happy Path case with a failure arm, is not blocking. Delete the sentence.

### 6. [nit] plan_coverage - plan phase 4 (`chg-GH-337-plan.yaml:2152`)

Gap: `dependsOn: [1, 2]` omits phase 3, although phase 4 edits eight paths phase 3 also edits and re-points readers phase 3 first re-points. No delivered code schedules on `dependsOn`, so nothing misfires; the edge is simply wrong.

### 7. [nit] system_spec_consistency - spec section 16 (`chg-GH-337-spec.md:444`), section 8.5 (`:335`), Appendix A (`:639`)

Gap: section 16 places "probe, transport selection, one diagnostic line" in `packages/cli/src/edge.ts`; the plan delivers them in `packages/cli/src/production.ts` (phase 2), where the delivered GitHub resolver lives. Section 8.5's "the production launcher supplies the fact" contradicts plan J-4 for GitLab. Appendix A's "transport matrix note that the GitLab column mirrors the reference pattern" invites a column that phase 7's first pinned constraint forbids.

### 8. [nit] ac_quality - spec AC-F7-5 (`chg-GH-337-spec.md:515`)

Gap: "the step carries the provider's own failure": the step carries only its outcome; the provider's code is on the ledger record (`closeout.ts:2020-2042`), as the criterion's next clause says.

### 9. [nit] cross_artifact_consistency - plan (`chg-GH-337-plan.yaml:2266`), test plan (`chg-GH-337-test-plan.md:2618`)

Gap: "the four new non-read steps": the flow registry has three (`flows.ts:45-64`); four is the count of write routes.

## Informational

### 10. Phase 3's control claim for `parity-gate.test.ts` has one ordering condition

`tests/conformance/parity-gate.test.ts:1525-1533` derives GitLab's identity scheme from the first tenant route whose URL contains `/merge_requests/` (`:1456-1458`, `:1477-1481`). Once phase 3 adds the discussion route, the suite stays a read-only control only if the merge-request route precedes it. Appending satisfies that; the reverse order turns the control red, and the fix is inside the declared tenant file.

### 11. J-13 (residual (d)) is sound and not blocking

A `clean` fixture sits outside the registry equality: `tests/boundaries/fixture-coverage.test.ts:131-140` compares registered ids with violation cases only, and the `gitlab` confinement entry admits the import. The declaration is required because TC-GLB-GATE-002 names `tests/boundaries/fixtures/**` as extended.

### 12. Verified and cleared this iteration

- Ledger: 37 ACs defined, 37 owned; 73 cases, each owned once; every AC has cases; every case's Related IDs mirror the section 3.1 matrix; 23 + 11 + 9 + 12 + 12 + 5 + 1.
- Phase 1 is one coherent commit: a single decision with everything three delivered gates bind to it, and no required path is undeclared. The cost is review width.
- The two amendments: TC-GLB-PIPE-001 matches AC-F5-1; TC-GLB-GATE-003 now admits the `GITLAB_TOKEN` name, consistent with TDR-0085 item 3 and the plan.
- All phase 7 anchors cited in the plan match the tree.

### 13. TDR-0085

Unchanged: Proposed, untracked, declared in phase 1; `tests/checks/decision-record.test.ts` passes with the record on disk; the critic pass is owed at the pull request.

### 14. Branch and tool state

HEAD `cdbc7ce6c`, 11 ahead of and 0 behind `main-tools` (`fc8cc96f0`). `plan diff` answers "could not be read" on this lane, which the plan's fallback already covers.

### 15. What this verdict rests on

The green-commit claim is established by census and simulation, not by execution. The plan's scope-rule trigger remains the correct response to any reader the census missed.

## Advisories the PM should clear (none gates this verdict)

1. Now, PM-owned: post OQ-1 on #342 and correct the pm-notes rationale (finding 2).
2. Before phase 6, a test-plan touch-up: finding 1 and finding 4.
3. At the next touch of the plan and spec: finding 3 and nits 5 to 9.

No phase reopen is recommended and nothing is escalated.
