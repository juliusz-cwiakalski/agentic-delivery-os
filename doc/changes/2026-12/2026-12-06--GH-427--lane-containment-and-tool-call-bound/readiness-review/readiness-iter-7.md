# Readiness Review Iteration 7

Verdict: READY
Work Item: GH-427
Date: 2026-12-09
Pause Required: no

Finding counts: critical 0, major 0, minor 0, nit 3. No blocking finding.

This is the third readiness pass on the narrowed scope (CEO-D-197: read, grep and edit
containment plus the seat state-location stanza; shell, glob, list and the
tool-call bound's live source are #468 residuals) and the first after the
iteration-6 remediation. `plan validate GH-427` names the contract as the plan source
(`verdict=valid`, `artifact=yaml:chg-GH-427-contract.yaml`, `tier=full`,
`readyForDevelopment=true`), so the contract's `work` section is the plan under review.
Revision 47 is the reviewed revision.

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

## Findings

No blocking finding. Three non-blocking nits, none of which changes a claim about
delivered behaviour, a criterion, a proof, a test or a plan step.

1. [nit] cross_artifact_consistency — `doc/guides/engine-first-operations.md:85`
   and `.opencode/opencode.jsonc:7-8`.
   Gap: These two delivered surfaces still use the older shorthand — the operator
   note says the block "confines a lane's read, grep and edit tools to the worktree,
   its `tmp` and the default state root, naming the external directory on a
   refusal", and the config header says "a denial names the external directory
   boundary". The contract goal, `AC-01`/`AC-02`, `PROOF-02`, the contract notes,
   TDR-0089 C-1/D1 and the three remediated pages (`feature-harness-adapters.md:78-79`,
   `feature-state-layer.md:59-60`, `migrating-to-per-repository-state.md:138-139`)
   all state the precise class-plus-target wording: `Permission denied:
   external_directory` with the tool's failure header naming the target path and no
   literal directory string printed in the permission message. The shorthand is
   compatible with the live evidence (the header names the target path, which names
   the directory; TDR D1 also records the committed denial's `<dir>/*` resource), so
   it is not a false claim — only a precision drift on the two surfaces iteration-6
   did not list.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Align both sentences to "the failure header names the target path
   while the permission message prints no literal directory string", or explicitly
   mark `<dir>/*` as the rule resource rather than the printed message.

2. [nit] cross_artifact_consistency — contract `DEC-05` line 77.
   Gap: `DEC-05` says TDR-0089 was "amended at commit `2293bee6e`". That commit
   exists and did amend the record (the class-plus-target wording), but it predates
   the amendment that moved the external `read`/`edit` Evidence row to `FACT (live)`
   and the confidence caveat (`e75d1afe3`, revision-47 pointers at `77e3a2498`). At
   `2293bee6e` the record's Evidence row still labels the read/edit arms
   `ASSUMPTION` and its confidence rating still says "documented pre-checks, not
   separate live probes" — the exact state iteration-6 finding 1 required to change.
   The pointer is valid but understates the record's current provenance.
   Suggested remediation target phase: specification
   Suggested fix: Name the live-evidence amendment (`e75d1afe3`) or the latest
   amendment (`77e3a2498`) instead of `2293bee6e`, or drop the specific commit id and
   cite the record at HEAD.

3. [nit] cross_artifact_consistency — TDR-0089 traceability line 100.
   Gap: The record says the contract carries "§flags `security` and
   `first-of-a-kind`", while contract revision 47 declares `active: ["security",
   "contract", "first-of-a-kind"]`. The `contract` flag is omitted.
   Suggested remediation target phase: specification
   Suggested fix: Add the `contract` flag to the traceability sentence.

## Prior Findings — Closure (iteration 6)

1. [major] TDR still called external read/edit an `ASSUMPTION` and scheduled the
   check scratch-only — **CLOSED.** The record now carries a `FACT (live, delivered)`
   row for the four arms at tip `33c5fe894` (line 111) and a `FACT (live)` Evidence
   row for read/edit (line 264); C-1 (line 151), D1 (line 351), the confidence rating
   (line 452) and Implementation Plan step 4 (line 438) all state the lane-worktree
   root and the class-plus-target wording. `grep` for `ASSUMPTION`, "documented
   pre-check" and "not separate live probes" returns no surviving claim. The index
   row (line 271) repeats the four live arms. Contract `VFACT-21`, `AC-02`,
   `PROOF-02`, `OQ-02`, `DEC-01` and the pm-notes record at `33c5fe894` match.
2. [minor] stale revision/API/amendment pointers — **CLOSED for revision and API
   ids.** Revision 47 appears in all four TDR pointers (lines 31, 100, 232, 457);
   `API-04`/`API-05` are used. The amendment-commit pointer is refreshed to a valid
   but not-latest commit — nit 2 above, not a refutation.
3. [minor] three pages looser than the class-plus-target wording — **CLOSED for the
   three named pages** at `afd41c155`: `feature-harness-adapters.md:78-79`,
   `feature-state-layer.md:59-60` and `migrating-to-per-repository-state.md:138-139`
   now read the precise wording. The shorthand survives on the operator note and the
   config header — nit 1 above, outside the iteration-6 list.
4. [nit] PH-03 "committed shape" — **CLOSED.** Revision 47 says the two source files
   are "semantically unchanged against the base, carrying only formatting edits".
   Verified against the base..HEAD diffs: `dispatch.ts` is a doc-comment line-wrap and
   `opencode-transcript.ts` is a return-object re-wrap; no semantic change.

No finding is persistent from iteration 6. Nits 1 and 3 are newly recorded; nit 2 is a
residual of the finding-2 remediation but not a blocking gap.

## Cross-Artifact Checks Performed

- **Same four live arms.** Contract `AC-02`/`VFACT-21`/`PROOF-02`/`OQ-02`/`DEC-01`,
  TDR lines 111, 264, 351, 438 and 452, the `doc/decisions/00-index.md` detail row, and
  the pm-notes check at `33c5fe894` all state the same four attempts: a read of an
  external system file, a grep of an external directory, an edit of an existing
  external home file and a write of an absolute external path, each refused with
  `Permission denied: external_directory` and a failure header naming the target path;
  the external file unchanged, no external file created, an in-worktree read/grep/edit
  succeeding, and the session continuing, rooted at the lane worktree.
- **Same refusal wording.** The record, the contract, `PROOF-02` and the three
  remediated pages agree on message + failure header + no literal directory string.
  The two shorthand survivors are nit 1.
- **Manual evidence is not stale.** `.opencode/opencode.jsonc`,
  `.opencode/agents/**` and `packages/core/src/domain/dispatch-prompt.ts` are unchanged
  since `33c5fe894`; only docs, the contract and the record changed after the check.
- **Removal is complete.** `grep` for `lane.tool-call-bound`, `toolCallBound`,
  `runningToolCall` and `toolCallBoundMs` finds no reference in tracked
  `packages/*/src`, `tests`, `scripts`, `.opencode` or `.ados-claude`; the only
  remaining mentions are the residual disclosures (six pages, the changeset and the
  change artifacts). `packages/core/dist/domain/dispatch-tool-call.*` is git-ignored
  (`.gitignore:14`) and not delivered. `catalog.ts`/`defaults.ts` are byte-identical
  base..HEAD.
- **The narrowed tests are green.** `bun test` on
  `tests/checks/harness-lane-containment.test.ts` and
  `tests/checks/seat-prompts-name-state.test.ts` reports 26 pass / 0 fail. TC-01
  asserts the eight agent lists, the per-seat external denial, the true state-root
  edit outcome (four allowed, four denied) and disclaims the glob/list/shell arms.
  TC-03 scans all 24 agent definitions and the built prompt.
- **Pages and state stanza agree.** All 24 `.opencode/agents/*.md` and all 24
  regenerated `.ados-claude/agents/*.md` carry the stanza; the built prompt carries the
  State detection sentence; the six `goal.docs` pages carry shell, glob, list and the
  bound's live-source residuals with the `2.3.2` evidence and #468.
- **Release obligations match the narrowed change.** The lockstep minor changeset
  covers the five fixed packages; the state stanza and regenerated plugin are present;
  the changeset description names the withdrawn bound and #468; the `security`
  acceptance fixture exists; TDR-0089 remains `Proposed` for the owner's
  pull-request acceptance; `chg-GH-427-open-items.yaml` is empty.
- **Plan coverage.** PH-01 -> AC-01; PH-02 -> AC-03; PH-03 -> AC-04; PH-04 ->
  AC-02 and AC-04. Every criterion has a proof obligation (PROOF-01..04), and every
  proof names its test or manual method.

## Mechanical Evidence

- `jaiship lint change GH-427`: `verdict=pass`, `reachedStep=measures`, 0 findings
  (two advisory `paths`/`measures` warnings only), head `77e3a2498`.
- `jaiship preflight GH-427`: `verdict=pass`, 7 checks, 0 misses; `typed-block`
  skipped because the tracker could not be read (as in prior iterations).
- `jaiship plan validate GH-427`: `verdict=valid`, `tier=full`,
  `readyForDevelopment=true`.
- `bun test tests/checks/harness-lane-containment.test.ts
  tests/checks/seat-prompts-name-state.test.ts`: 26 pass / 0 fail.
- `bun test tests/checks/doc-conformance.test.ts`: 75 pass / 0 fail.
- `bun run scripts/checks/privacy-literals.ts`: 0 violations.
- `git diff 33c5fe894..HEAD -- .opencode/opencode.jsonc .opencode/agents
  packages/core/src/domain/dispatch-prompt.ts`: empty (manual evidence still matches
  the delivered surface).
- `git diff a8983f70b..HEAD -- packages/core/src/contracts/dispatch.ts
  packages/adapters/src/harness/opencode-transcript.ts`: formatting-only.

## Non-Blocking Observations

- The typed phase ledger still carries `clarify_scope`, `specification`,
  `test_planning`, `delivery_planning` and an open `dor_check` only; it has no
  `delivery` entry while the branch and pm-notes record PH-01..PH-04 as delivered.
  Reconcile the ledger before the DoD check; this does not change the artifact
  verdict. (Persistent from iteration 6.)
- The recorded full `ts-aggregate` green is at `29639dc6b`; the final revision-47
  doc/contract/record edits landed after it. The doc-only gates re-ran (doc
  conformance 75/75, privacy 0, `preflight`, `lint`), and phase 9 re-runs the
  aggregate on the final tree; confirm it there before the DoR/DoD sign-off.
- The source ticket could not be re-read from the tracker in this environment
  (`typed-block` skipped); the assessment uses the ticket-requirement and
  acceptance summary recorded in `chg-GH-427-pm-notes.yaml` and the owner's
  CEO-D-197 narrowing, which the contract mirrors.

The Definition of Ready gate is satisfied. Delivery is not blocked; TDR-0089 remains
`Proposed` until the owner's GH-427 pull-request acceptance.
