# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-337
Date: 2026-12-04
Pause Required: no

Artifact set reviewed in full: `chg-GH-337-spec.md` v1.0 (36 ACs, 24 sections), `chg-GH-337-test-plan.md` v1.0 (72 cases, 11 families), `chg-GH-337-plan.yaml` v1.0 (7 phases, 61 distinct declared paths across 86 declarations), `chg-GH-337-pm-notes.yaml`, `doc/decisions/TDR-0085-gitlab-adapter-cli-first-provider-transport.md` (Proposed, untracked, read from disk), and the ticket body as relayed. Every claim below was checked against the delivered source, the current-truth pages, and the delivered pinning suites, not against the artifacts' own restatement of them. No source file was modified; the only write is this review.

Headline: the specification and plan are unusually well evidenced, and three of the attacks named in the brief land in the artifacts' favour (J-1 is genuinely forced, J-4 is grounded, and the trap-name pin is correctly left undeclared). Seven blocking findings nonetheless remain. They cluster in two places: (a) the plan's central green-commit invariant ("every other suite is green at its own commit") is false, because three delivered suites pin the GitLab declaration this change flips and are neither declared nor excluded, and the documentation-pin layer is wider than the plan's list; (b) two load-bearing specification claims are not realisable within the change's own scope - the discussion-page truncation rule has no carriageable provider signal, and the ticket's live end-to-end half is promised as "operator-evidenced at the PR" while the plan itself establishes that nothing in production constructs a GitLab client.

Facet convention: a facet is FAIL when a blocking finding lands on it; a PASS facet may carry advisories, and none of them gates this verdict.

## Facet Summary

- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Counts: 7 blocking (1 critical, 6 major), all new this iteration; 4 minor advisories; 1 nit; 3 informational notes. Six FAIL facets carry these seven findings (three findings sit on two facets each).

## Blocking Findings

### 1. [critical] ac_quality, cross_artifact_consistency - spec DM-6 (`chg-GH-337-spec.md:267`), AC-F4-3 (`:476`), AC-F4-4 (`:477`), section 8.4.3 (`:311`); test plan TC-GLB-READ-005 (`chg-GH-337-test-plan.md`, section 5.2)

Gap: the bounded-thread-set safety rule is written on a signal the change cannot receive. DM-6 and AC-F4-4 make "a page whose provider-reported total exceeds what the bounded page returned" a classified read failure, and that rule is the whole mitigation for RSK-6 ("a bounded discussion page hides an unresolved thread and closeout treats the request as review-complete"). Three delivered facts close that route:

- `packages/adapters/src/io/provider-transport.ts:22-38`: `ProviderResponse` is exactly `{ status: number; body: unknown }`. The seam carries no response headers, and Appendix B 1..6 / NG-2 forbid a contract change to add them.
- GitLab's discussion listing reports paging in link/total headers, not as a body field, so there is no in-body total to read either. The spec's own recorded GitLab posture says so: section 8.4.1 (`:284`) records `read-pipeline-run` as `bound=declared; count=absent`, TQ-8 and plan phase 2 (`chg-GH-337-plan.yaml:668-674`) both state that this client reports no page count and the transport invents none, and TDR-0085 Decision item 4 restates it.
- Phase 2's transport returns only `{ status, body }` even on the CLI path, deliberately, and "the transport adds no count of its own".

Consequence: TC-GLB-READ-005 steps 2 and 3 can pass only against a tenant body field the real provider never returns, which is exactly the "papers over it" failure mode this gate exists to catch: an unfalsifiable fixture would prove the fixture. Appendix D lists the six fixture-decided provider details and does not list this one, and it does not state a fallback rule for a provider that reports no total.

What I require, before delivery: DM-6, AC-F4-3, AC-F4-4, section 8.4.3 and TC-GLB-READ-005 must name the truncation signal that the delivered seam can actually observe, including the no-total fallback. The sound and already-tested-adjacent alternative is a fullness rule - a bounded page that is exactly at the declared page size is treated as incomplete and fails the read, a short page succeeds, one over fails - which needs no provider count and is assertable exactly as TC-GLB-READ-005 step 5 already words its boundary arms. If instead header access is wanted, that is a core contract change and belongs in its own additive round, not in this one.

Suggested remediation target phase: specification
Suggested fix: replace "provider-reported total exceeds what was returned" with the page-fullness rule (or state the exact body field the tenant and the provider both carry, if one exists), delete "preserved page counts" from AC-F2-4 with the same logic (see advisory 9), and re-point TC-GLB-READ-005's oracle at the declared page size.

### 2. [major] plan_coverage, cross_artifact_consistency - plan header, "DECLARED TRANSIENT" block (`chg-GH-337-plan.yaml:243-262`, claim at `:261`)

Gap: the transient declaration is incomplete, so the plan's load-bearing invariant is false. The plan states "Every other suite is green at its own commit (the GH-413 rule)". Three delivered suites hard-code the outgoing GitLab declaration or the outgoing failure classification and go red inside the declared window while appearing in no phase's `scope.files`, no read-only control list, and no "NOT RUN" exclusion:

- `tests/behaviour/closeout-milestone-sync.test.ts:527` - `const expected = name === "gitlab" ? "adapter-not-implemented" : "provider-unsupported";` then `expect(step.reason).toBe(expected)`. Red at phase 1's commit (close-milestone becomes `plan-restriction`). This suite is named nowhere in the plan.
- `tests/conformance/tracker-taxonomy.test.ts` - three separate pins. `:536-546` asserts the GitLab `auth-shape` arm is `recorded-difference`, classifies as `tracker.transport.failed` and `ownsStatus === false`; `:613-624` asserts the same for `payload-shape` on GitLab; `:640-643` asserts `accounting.providers.gitlab["workflow-state-mismatch"].gapReason === "adapter-not-implemented"`. Red at phase 1 (the reason) and again at phase 3 (the status). This suite is named nowhere in the plan.
- `tests/conformance/family-classification.test.ts:250` (`expect(result.ownsStatus).toBe(false)` for the recorded arm) and `:261` (`entry.provider === "jira" ? "provider-unsupported" : "adapter-not-implemented"`). Red at phase 1 and again at phase 3, but declared only in phase 5's scope (`chg-GH-337-plan.yaml:1227`).

Why this blocks rather than niggles: no phase's verify line runs any of the three (`tests/conformance/tracker-taxonomy.test.ts` and `tests/behaviour/closeout-milestone-sync.test.ts` appear in no verify line at all), so the failures surface first at lifecycle phase 9's `pnpm check` and then at the phase-11 push, where the plan forbids a delivery phase from repairing the doc-side causes and the `commit` primitive requires a declared scope for the rest. The outcome is a gate that fails with unowned failures and either an undeclared edit or a stop-and-report. The two suites that are genuinely "red by declaration" (`tests/structure/reference-behavior.test.ts`, `tests/checks/doc-conformance.test.ts`) are declared correctly and their window is genuinely bounded - I verified there is no pre-commit or pre-push gate in this repo (`.husky/commit-msg` is warn-only and `exit 0`), the branch is unpushed, the `phase` and `commit` primitives run no battery, and `pnpm check` runs once, at lifecycle phase 9, after the phase-7 reconciliation - so the transient mechanism is sound and only its set is wrong.

Suggested remediation target phase: delivery_planning
Suggested fix: add `tests/behaviour/closeout-milestone-sync.test.ts`, `tests/conformance/tracker-taxonomy.test.ts` and `tests/conformance/family-classification.test.ts` to the phases that first invalidate them (1 and 3) as ordinary scope entries to be updated in the same commit, add their suites to those phases' verify lines, and restate the header claim as "every suite is green at its own commit except the two declared transients".

### 3. [major] plan_code_area_coverage - plan phase 5 `scope` (`chg-GH-337-plan.yaml:1222-1249`), spec AC-F9-4 (`chg-GH-337-spec.md:521`)

Gap: phase 5 cannot deliver AC-F9-4 from inside its own declared scope. Re-deriving the GitLab family postures is not an edit to `accounting.json` alone:

- `tests/conformance/support/fixtures.ts:158-160` makes a `covered` posture require a `fixture` that resolves on disk, and `:172-196` makes a `recorded-difference` posture require the referenced register entry to carry `failure-classification`. Phase 5 drops that class from `gitlab-read-delivery-request`, so the three GitLab cells that reference it (`auth-shape`, `rate-limit`, `payload-shape`) cannot stay `recorded-difference`.
- Moving them to `covered` requires the fixtures to change with them, because those fixtures currently encode the recorded difference: `tests/fixtures/providers/gitlab/families/auth-shape.json` carries `"classification": "tracker.transport.failed", "ownsHttpStatus": false`. The same is true of `rate-limit.json` and `payload-shape.json`.
- Phase 5 declares `tests/fixtures/providers/traps/gitlab.traps.json` and `tests/fixtures/providers/conformance/{gitlab,stateful/gitlab}/tenant.json` but no `tests/fixtures/providers/gitlab/**` folder and no family fixtures. That folder is declared only by phases 1-4 (`:592-593, :812-813, :927-928, :1070-1071`) and not by phase 5's `folders` list (`:1242-1243`), so a coder in phase 5 who needs the edit is outside the declared scope, which is the plan's own stop condition ("A PATH LANDS OUTSIDE THE DECLARED SCOPE").

The new trap entries phase 5 adds have the same problem: each `fixtureReference` must resolve to a committed fixture, and the fixtures for the new depth live under `tests/fixtures/providers/gitlab/`.

Suggested remediation target phase: delivery_planning
Suggested fix: add `tests/fixtures/providers/gitlab` (or the exact family and trace fixture paths) to phase 5's `scope.folders`, and add one line to phase 5's comment naming the three family fixtures whose `expected.classification`/`ownsHttpStatus` move with the re-derived postures.

### 4. [major] plan_doc_update_coverage - spec Appendix A (`chg-GH-337-spec.md:620-632`), plan phase 6 pins (`chg-GH-337-plan.yaml:1300-1330`), plan phase 7 (`:1390-1450`)

Gap: the documentation layer this change must keep green is wider than the seven pages the artifacts list, and two of the extra pins will fail at the phase-9 gate in a way no delivery phase may repair.

- `tests/checks/operation-count-pages.test.ts` is a line-anchored prose pin over the exact page lifecycle phase 7 rewrites: `feature-provider-client-seeds.md` lines 9, 21, 58, 72 and 297, plus the "nine" line sets it enumerates per page (the reader in `lineAt` uses the literal line number). Phase 7's obligation for the seeds page is "summary and three-seed paragraph; the seed table's GitLab row; the capability and gap posture; the GitLab normalization paragraphs; the transport-composition paragraph; the trap-catalog minimums; the public API surface row" - i.e. insertions and rewrites above and at those anchors. The suite appears in no phase's scope, no read-only control list, and no Appendix A row; it is also not in the test plan's section 7.1 updated-versus-control register. When it fails at phase 9, `@doc-syncer` is out of the loop and no delivery phase may edit `doc/spec/**` (plan trigger, `chg-GH-337-plan.yaml:326`).
- `tests/structure/reference-behavior.test.ts::probeFailures` (`:285-303`) collects every row in the transport section whose first cell starts with `provider.cli.` and compares the sorted list with `GITHUB_CLI_REFUSAL_CODES`. If phase 7 documents the GitLab probe as a second table of the same three codes - the obvious way to "record the GitLab transport position" - the count comparison (`documented.length !== machine.length`) and the join comparison both fail. Nothing in Appendix A or phase 7 says the GitLab probe note must cite the shared three-code vocabulary rather than restate it as rows.
- Two current-truth sentences that Appendix A's monorepo row does not cover keep claiming the outgoing posture after reconciliation: `doc/spec/features/feature-monorepo-scaffold-toolchain.md:19` and `:239` both say "the Jira, GitLab, and GitHub client slices (GitHub and Jira with closeout writes, GitLab reads only)". Appendix A's monorepo row covers only the confinement narrative.
- `doc/spec/features/feature-closeout.md:367` states "GitLab implements it provider-unsupported/declares it adapter-not-implemented ... its ticket, label, unassign, owed-flip, and thread steps are gaps", and `:574` states that a GitLab-hosted closeout "succeeds with a gap summary and exit 0". The thread half of both becomes false (see finding 6). Appendix A's closeout row is worded loosely enough ("the statement that GitLab writes remain declared gaps") that a reconciler could leave both sentences untouched.

Suggested remediation target phase: delivery_planning
Suggested fix: add `tests/checks/operation-count-pages.test.ts` to the phase-6/phase-7 obligation list with the exact anchors it pins, add the probe-row constraint to the phase-7 reference-behavior obligation, and add one Appendix A row for the two monorepo overview sentences and the closeout thread/posture sentences (or extend the existing closeout row to name them).

### 5. [major] cross_artifact_consistency - spec section 18 (`:555-561`), Appendix E (`:675`), OQ-1 (`:408`), section 7.2 (`:226`); pm-notes OQ-1 ruling; plan `doneArtifacts` (`chg-GH-337-plan.yaml:1512-1514`)

Gap: the artifacts promise an operator run the delivered product cannot perform, and the ticket's acceptance criterion is therefore discharged by assertion. Three statements are made:

- spec Appendix E: "a live end-to-end run is an operator-evidenced activity rather than a CI gate"; section 18: "the decision record ... is cited"; pm-notes OQ-1: "A LIVE end-to-end run is operator-evidenced at the pull request"; plan phase 7: the PR "carrying the evidence-boundary note (the offline end-to-end proof plus the operator-evidenced live run owned by the M3 EC-5 wave)".
- The same plan's "WHAT THIS CHANGE DOES NOT OWN" block (J-4) and TDR-0085's FACT establish that no production consumer constructs a GitLab client today: `createGitLabClient` is called only from `packages/testkit/src/conformance/adapters.ts:120`, and `packages/cli/src/edge.ts:1974` only accepts a client a caller supplies. Phase 2 explicitly adds no launcher probe and no GitLab-backed command.
- spec section 7.2 [OUT] and NG-7 forbid migrating the lifecycle engines, the closeout transaction and the review-feedback flow onto new GitLab writes.

So on the one hand the PR is said to carry an operator-evidenced live delivery, and on the other hand nothing in the delivered product can start one. Both cannot be true. The honest statement - which the plan's own J-4 and DoD already approach - is that this change proves the lifecycle path offline end to end and that the live half is owed by the named EC-5 delivery, with the owner's acceptance of that split recorded. What must not ship is a PR note asserting evidence that does not exist, because that is the one artifact the human reviewer will read instead of re-deriving the boundary.

Suggested remediation target phase: specification
Suggested fix: in Appendix E, OQ-1's resolution and section 18, state that no production composition constructs a GitLab client in this change, so a live end-to-end run is not performable at this PR; name EC-5 (plus the story that composes a GitLab code host) as the owner of the live half and record the owner's acceptance in pm-notes; correct the plan's `mergeRequestUrl` wording to "states the evidence boundary and the owed live run" rather than claiming the run.

### 6. [major] system_spec_consistency, cross_artifact_consistency - spec section 5.1 F-1 (`:138`), DM-10 (`:271`), section 8.4.1 (`:285`), AC-F1-2 (`:449`)

Gap: `write-comment` at `adapter-not-implemented` contradicts the operation's delivered meaning and the owner's role boundary. The spec's rationale is "a merge-request note is code-host work that the provider offers and that no owner decision excludes". Current truth says the operation is a work-item comment, not a merge-request note:

- `doc/spec/features/feature-provider-client-seeds.md:21` describes the GitHub support as "carrier-free issue comments", in the same list as "labels, assignee clears, issue transitions".
- The conformance flow pairs the write with the work-item read in one assertion family: `packages/testkit/src/conformance/flows.ts:76-85` (`comment-provenance.read-comments` is `read-work-item`; `comment-provenance.carrier-roundtrip` is `write-comment`), so a supported `write-comment` is proven by reading the comment back through `read-work-item` - an operation this change keeps a gap.
- OQ-M3-04's answer assigns backlog management to GitHub Issues and Jira; a work-item comment write is backlog work and is excluded by the same role boundary that produces the four `plan-restriction` gaps. No owner answer anywhere in the M3 set mentions code-host comments.

So the reason set is not internally consistent: if the four tracker writes are excluded because the provider's tracker surface is out of role, the comment write on that same surface is excluded for the same reason. Either `write-comment` is `plan-restriction` with that anchor, or the spec must show which closed operation expresses a merge-request note and what the conformance step would assert; as written, neither the anchor nor the projection exists. This is the load-bearing decision of F-1 (DEC-1, DM-10, the parity cell and the trap accounting all restate it), so it must be re-anchored before the plan is executed, not discovered at review.

Suggested remediation target phase: specification
Suggested fix: decide `write-comment`'s reason with an anchor: `plan-restriction` on the backlog role boundary, or `adapter-not-implemented` with the explicit statement that the operation's delivered target is a work-item comment, that GitLab's work-item surface is excluded, and why a merge-request note is expressible through this operation at all. Update DM-10, section 8.4.1, AC-F1-2, the parity cell text, the trap-accounting note and the test plan's CAP-002 row together.

### 7. [major] cross_artifact_consistency - spec DM-1 (`:262`), AC-F7-4 (`:504`), NG-7 (`:118`), section 7.2 (`:226`); plan phase 1 (`chg-GH-337-plan.yaml:566-590`)

Gap: the declaration flip changes the behaviour of a delivered consumer that no phase touches, and the change's own scope forbids repairing it. `packages/core/src/domain/closeout.ts:454` decides a step's support from `capabilities.supportedOperations`, and `:1975-1979` then calls `provider.resolveDeliveryThread`. `CloseoutProviderRuntime.resolveDeliveryThread` is a required member (`packages/core/src/contracts/closeout.ts:810`). The one production consumer that accepts a GitLab client is `packages/cli/src/edge.ts:2116-2160`, and its `resolveDeliveryThread` is a hard-coded `{ ok: false, code: "provider.payload.invalid" }` with the stale detail "GitLab has no closeout write surface".

After phase 1 the declaration says `resolve-delivery-thread` is supported, so a closeout plan built on GitLab capabilities emits the step as apply, the runtime refuses it, and the step reports a failure instead of the `skipped-gap` that `doc/spec/features/feature-closeout.md:574` documents ("the transaction succeeds with a gap summary and exit 0"). The regression is latent rather than live only because nothing builds a GitLab client today - which makes it exactly the kind of latent inconsistency a readiness gate should surface, since it becomes live the moment EC-5 composes one. `tests/behaviour/closeout-capabilities.test.ts` is in phase 1's scope but only builds the plan, so it will not catch it; `tests/behaviour/closeout-milestone-sync.test.ts` covers only the milestone step.

Suggested remediation target phase: specification
Suggested fix: state explicitly what a GitLab-supplied closeout runtime does with the newly supported writes - either the composition supplies the client members (which needs `packages/cli/src/edge.ts` in a phase's scope and an explicit narrowing of NG-7 to "no new GitLab write beyond the closed operations both consumers already express"), or the declaration flip is accepted as adapter-level only and the spec records that a GitLab-supplied closeout reports those steps as refused, with a case pinning that outcome and `feature-closeout.md:367/:574` reconciled accordingly.

## Advisory Findings (non-blocking; none gates this verdict alone)

### 8. [minor] system_spec_consistency - spec section 23 glossary (`:601`), Appendix A (`:620-632`), current truth `doc/spec/features/feature-adapter-ports.md:93`, `feature-provider-client-seeds.md:74`, `feature-closeout.md:831`, `doc/overview/glossary.md:117`

Gap: `plan-restriction` is introduced as a capability gap reason for the first time - no delivered `AdapterContract` uses it (`packages/adapters/src/gitlab/capabilities.ts`, `github/capabilities.ts`, `jira/capabilities.ts` all use only `adapter-not-implemented` and `provider-unsupported`) - and its meaning exists only in this change's glossary and in source comments. Every current-truth page enumerates the three reasons without semantics, and Appendix A requires no page to gain the distinction. F-1's entire value proposition is that "a role boundary must be distinguishable from unfinished work", so the distinction has to become current truth, not remain a change-local convention. Advisory because no gate fails on it and the change is still executable.

Suggested remediation target phase: specification
Suggested fix: add one Appendix A row (the gap-reason vocabulary paragraph in `feature-adapter-ports.md`, cross-referenced from `feature-provider-client-seeds.md`) defining the three reasons, in particular that `plan-restriction` names a product or delivery boundary rather than a provider limitation or a backlog item, with the anchor requirement.

### 9. [minor] ac_quality - spec AC-F2-4 (`:459`), test plan TC-GLB-TRAN-008 (section 5.1 index and 5.2 details)

Gap: both require "identical ... page counts", but this adapter reports no page count anywhere: section 8.4.1 records `count=absent`, TQ-8 and plan phase 2 (`:668-674`) say the transport invents none, and `packages/adapters/src/gitlab/client.ts` returns a plain array. An AC that asserts equality of a value that never exists is not testable as written; the intended property is "the delivered collection shape (no count) is identical through both transports". Same root as finding 1.

Suggested remediation target phase: specification
Suggested fix: replace "and preserved page counts" with "and the identical delivered collection shape, which reports no page count"; mirror in TC-GLB-TRAN-008.

### 10. [minor] ac_quality - spec AC-F1-2 (`:449`), DM-1 (`:262`), plan phase 1 (`chg-GH-337-plan.yaml:376-382`)

Gap: AC-F1-2 says "each gap carries its stated justification", but `CapabilityGap` is `{ operation, reason }` (`packages/core/src/contracts/adapter-capabilities.ts:48-51`) and NG-2 / Appendix B 1 forbid adding a field. The plan hedges - "the declaration carries each gap's justification as declared data or declared prose naming its anchor" - so the AC reads as a data requirement while only prose can satisfy it, and TC-GLB-CAP-002 can only assert it by scanning source text. Advisory: it costs a coder a wrong turn and a reviewer a comment, not a defect in behaviour.

Suggested remediation target phase: specification
Suggested fix: state in DM-1 and AC-F1-2 that each gap's justification is declared prose beside the declaration (a source comment and the reference page), and that the machine-checked half is the reason value alone.

### 11. [minor] plan_code_area_coverage, testability - test plan TC-GLB-LAND-003 (section 5.2), plan phase 1 scope (`chg-GH-337-plan.yaml:575-590`)

Gap: TC-GLB-LAND-003 (Critical) accepts a type-level probe as one enforcement route ("where TypeScript is the enforcement, that the type-level probe fails"), and the delivered pattern for that is `tests/types/*.type-test.ts` compiled by `pnpm typecheck` through `tests/types/tsconfig.json` (for example `tests/types/merge-landing.type-test.ts`, which proves exactly the seven non-representable landing strategies). No phase declares `tests/types/**`, and phase 1 assigns the case to a runtime suite only. Either the case is proven at runtime (key set plus recorded request bodies, which is weaker than "not representable" but honest) or a type probe is added outside the declared scope. Advisory because the runtime arms can satisfy the case.

Suggested remediation target phase: delivery_planning
Suggested fix: declare `tests/types/gitlab-landing-input.type-test.ts` in phase 1's scope and name it in TC-GLB-LAND-003, or state in the test plan that the case's enforcement is the runtime key-set and recorded-body arms only.

## Nits

### 12. [nit] spec section 16 (`:425-440`), section 8.4.2 (`:294-304`), plan phase 2 (`chg-GH-337-plan.yaml:717-722`)

Gap: phase 2 also corrects the neighbouring `github` comment in `.dependency-cruiser.cjs:295-297` from "TDR-0031 item 9" to "TDR-0032 item 9" (grounded in TDR-0085 Implementation Plan step 6), while section 16 says the confinement entry is "Meaning recorded; entry unchanged and still exact" and says nothing about the `github` comment. I verified the edit is safe: `tests/boundaries/boundaries.test.ts:86-110` asserts comment substrings only (not comment bytes) and the `pathNot` array is unchanged, so no declared read-only control breaks. Recording it in the spec costs one clause and saves a reviewer a question.

Suggested remediation target phase: specification
Suggested fix: name the neighbouring comment correction in section 16's confinement row.

## Informational

### 13. TDR-0085's provenance: a recorded risk for the pull request, not a readiness defect

The record was authored by `@architect` after the `@decision-advisor` seat reported its limit exhausted (`governance.driver` at `doc/decisions/TDR-0085-gitlab-adapter-cli-first-provider-transport.md:27`, pm-notes entries of 2026-12-04), so no independent `@decision-critic` pass ran, and the record declares that gap in its own text and in pm-notes. I checked whether that is mechanically fatal: `tests/checks/decision-record.test.ts:156-168` requires a tri-state critic verdict only for the fixed GH-335 record set (`TDR-0040`..`TDR-0043`), not for every record, so no delivered suite fails. The precedent is also exactly this: `TDR-0032`, the record this one mirrors, landed with review through `@reviewer` and the owner, and GH-338 has no `decision-review` artifact. The decision-critic pass is reserved for contested or high-blast-radius records; this one is R2, `reversibility: easy`, `blast_radius: team`, and its decider is the human owner at the PR. Verdict: not blocking. What I require is that the PR body asks the owner for the critic pass rather than leaving the substitution buried in pm-notes, and that the record stays `Proposed` with `decision_date: null` until the owner accepts it (phase 1's exit criteria already require exactly that).

### 14. Verified and cleared - the three named attacks that do not land

- **The trap-name pin is correctly left undeclared.** I expected `tests/fixtures/pins/trap-names.json` and `trap-names.sha256` to need regeneration when the GitLab trap catalog grows. They do not: both consumers assert prefix semantics - `tests/structure/conformance-family-accounting.test.ts:237-248` compares `delivered.slice(0, pin[provider].length)` against the pin, and `tests/structure/conformance-coverage.test.ts:879-897` asserts the pin's byte digest and the delivered prefix only - and `doc/spec/features/feature-provider-client-seeds.md:133` states that "family entries append after the pinned prefix and are never absorbed into it". A new `GL339-*`-family entry appends and leaves the pin byte-identical, so the omission is correct and the plan's "no frozen name changes or disappears" rule is consistent with it.
- **J-1 is genuinely forced.** All three cited gates hold: `tests/behaviour/providers/provider-capabilities.test.ts:198-213` ("declarations and implementations agree") requires a client member for every supported operation and forbids the member for a declared gap; the parity gate's `declaration-agreement` clause reads the adapter's own declaration; and `packages/testkit/src/conformance/coverage.ts:235-270` executes every supported operation in the mock tier and fails a supported operation with no client member by provider, flow, step and operation. A declaration-first commit would therefore be red three ways, so phase 1's bundling is a forced consequence of delivered gates, not an author preference.
- **J-4 is grounded and AC-F2-2's composition cases survive without a launcher edit.** AC-F2-2 and F-2 both forbid a probe "on a self-description path that does not compose", and the delivered precedent composes the same way: the GitHub fact is an optional member of the composition facts (`packages/cli/src/production.ts:995-999`), the resolver sits beside the pure adapter selection (`:2165-2178`), and the one diagnostic line is rendered through the composed program's own `compositionNotices` list (`:2524-2545`), with tests passing the fact explicitly (`tests/behaviour/providers/github-cli-transport.test.ts:558, 626`). A mirrored `gitlabTransportSelection` fact is testable at the composition boundary with the launcher untouched, and the delivered composition stays probe-free because the fact is absent.
- Also checked and sound: the 61 distinct declared paths and 86 declarations reproduce exactly from the plan file; the `.changeset` shape phase 1 declares matches `.changeset/config.json`'s five-package `fixed` group with `@delivery-os/testkit` correctly absent; `tests/structure/inventory.json`, `provider-surface.test.ts`, `content-inventory.test.ts` and `fixtures/ports/capabilities.ts` are all declared in the phases that move them; the AC/TC traceability is complete (36 ACs, 72 distinct cases, every AC present in the test plan, every case owned once); and `packages/cli/src/production.ts`'s export list is pinned by `tests/structure/content-inventory.test.ts:2800-2830`, which phase 2 declares.

### 15. Current branch state, for the record

`doc/decisions/00-index.md` already carries the TDR-0085 row (committed in `0d802e61d`) against a record that is still untracked. No delivered suite catches a dangling index row - the index checks are fixed-list (`tests/checks/doc-conformance.test.ts:1189-1214`, `tests/checks/decision-record.test.ts:106-112`) - so the only thing that lands the record is phase 1's declaration discipline. That is declared correctly and is the reason the trio is in phase 1's scope; this note exists so a later reader does not mistake the current tree for a defect the plan missed.

## What would flip this to READY

Two phases reopen, and no others:

1. **specification** - findings 1, 5, 6 and 7 (the four blocking specification defects: the uncarriageable truncation signal, the unperformable live-evidence claim, the mis-anchored `write-comment` reason, and the unwired closeout write under the flipped declaration), with advisories 8, 9, 10 and nit 12 taken in the same pass because they touch the same sections.
2. **delivery_planning** - findings 2, 3 and 4 (the transient set and the two invalidated suites, phase 5's fixture scope, the documentation-pin layer), with advisory 11.

Nothing in this review reopens `delivery`, and `test_planning` needs no separate pass: every test-plan change I require (TC-GLB-READ-005's oracle, TC-GLB-TRAN-008's wording) follows mechanically from a specification correction and can ride the specification iteration.
