# Readiness Review Iteration 5

Verdict: NOT_READY
Work Item: GH-427
Date: 2026-12-08
Pause Required: no

Finding counts: critical 1, major 4, minor 5, nit 1.

This is the first readiness pass on the narrowed scope (CEO-D-197: read, grep and
edit containment plus the seat state-location stanza; shell, glob, list and the
tool-call bound's live source are #468 residuals). Iterations 1-4 reviewed the
withdrawn wider scope and are not repeated here. `plan validate GH-427` names the
contract as the plan source (`verdict=valid`, `artifact=yaml:chg-GH-427-contract.yaml`,
`tier=full`, `readyForDevelopment=true`), so the contract's `work` section is the
plan under review.

## Facet Summary
- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Findings

1. [critical] plan_coverage / plan_code_area_coverage — `chg-GH-427-contract.yaml` `work.phases[2]` (PH-03) paths.
   Gap: `jaiship lint change GH-427` exits `1` with `verdict=fail` at `reachedStep=paths`: three `change.ref.unresolved` findings (`packages/core/src/domain/dispatch-tool-call.ts`, `tests/behaviour/dispatch-tool-call-bound.test.ts`, `tests/checks/tool-call-bound-default.test.ts` exist nowhere and are not declared `add`) and sixteen reported `change.paths.unmodified` findings for PH-03's declared write paths (`catalog.ts`, `defaults.ts`, `harness.ts`, `contracts/index.ts`, `app/dispatch.ts`, `domain/index.ts`, `cli/production.ts`, `cli/edge.ts`, the two deleted tests, `no-shell-dispatch.ts`, the config/dispatch fixtures, the port inventory and the content inventory). The bound was added and then removed inside this branch (`886cfa9dc` vs `bac9ed1d1`/`48bd12d3b`), so those paths are net-unchanged against the base; the plan still declares the already-landed removal as current write work, and its delete entries point at files that no longer exist. The plan is not executable as written and the contract's own lint gate fails.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Re-scope PH-03 to the remaining work (or record the removal as already-landed baseline and drop the three delete entries and the net-zero code paths), then re-run `lint change` and `preflight` and proceed only on a passing verdict.

2. [major] system_spec_consistency / cross_artifact_consistency — `.opencode/opencode.jsonc` header comment (committed; unchanged at HEAD `597aaf52a`).
   Gap: The delivered configuration's comment still says "A lane reads and searches only inside its checkout ..." and that `external_directory` is "checked before a tool's own action for an external path, an external search path, an external listing, and a shell command's external working or scanner-inferred directory". VFACT-17 (glob external search returns `0 matches` with no refusal), VFACT-18 (no `list` tool) and VFACT-19 (shell `find /` succeeds) refute the search-path, listing and shell arms, and TDR-0089 D3 declares them residuals. The comment was authored at `79ff6cbde` under the withdrawn wider scope and was not narrowed; `tests/checks/harness-lane-containment.test.ts` strips comments, so TC-01 passes while the delivered file overclaims.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Reword the comment to the delivered `read`/`grep`/`edit` class only and name shell, glob and list as #468 residuals, matching the narrowed harness-adapters page.

3. [major] ac_quality — contract `AC-04` / `PROOF-04` versus the pages named by `goal.docs`.
   Gap: AC-04 and PROOF-04 require each named page and the operator note to state shell, glob, list and the bound's live source "with their refuting evidence and #468". The committed `feature-agents-and-commands.md` states none of the four residuals; the committed `feature-config-layer.md` names the residuals and #468 but carries no refuting evidence; only `feature-harness-adapters.md` and the operator note carry the evidence, while `feature-state-layer.md` and the migration guide point at the harness page. The criterion is not met as written and is not testable as a single property over the named set.
   Suggested remediation target phase: specification
   Suggested fix: Narrow AC-04/PROOF-04 to "the harness-adapters page and the operator note carry the refuting evidence; every named page names the shell, glob, list and bound residuals as #468 and no page claims containment", or require the evidence on every named page.

4. [major] decision_capture / cross_artifact_consistency — `doc/decisions/TDR-0089-...md` lines 120, 151, 152 and 439.
   Gap: The governing record identifies the manual reference-host check as **AC-03 / PROOF-03** in its Context FACT, C-1 Source, C-1 Verification and Implementation Plan. In contract revision 43 the manual check is **AC-02 / PROOF-02**, and AC-03 / PROOF-03 is the seat-prompt property test. C-1's verification pointer therefore lands on the wrong obligation, and the record's traceability no longer matches the contract it governs.
   Suggested remediation target phase: specification
   Suggested fix: Update the TDR's manual-check references to AC-02 / PROOF-02 and align its numbering with revision 43 (recording any substantive correction as an amendment against the owner's pull-request acceptance).

5. [major] system_spec_consistency — `doc/spec/features/feature-dispatch-engine.md` frontmatter `summary` (committed; unchanged at HEAD `597aaf52a`).
   Gap: The `summary` value now ends `... final truth.""` (a doubled closing quote) from the incomplete bound revert in `48bd12d3b`. The block no longer parses as YAML: `YAML.parse` reports `Unexpected double-quoted-scalar at node end at line 8, column 5898`. The change's `doc-distribution-guard` derives the marker with a regex and passes, so no declared gate catches the malformed current-truth page.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Restore the summary to end `... final truth."`, and add a YAML-frontmatter parse to PH-03-S09's verify (or the doc guard) so a malformed block fails instead of passing.

6. [minor] plan_doc_update_coverage — contract `goal.docs` and PH-04-S01.
   Gap: `goal.docs` omits `doc/spec/features/feature-dispatch-engine.md`, a current-truth page PH-03-S09 reverts and `preflight` reports as proposed; AC-04's "named by the goal" therefore does not cover it. PH-04-S01 names only "the state stanza and its TC-03 check" for `feature-agents-and-commands.md`, not the residual disclosure AC-04 requires.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Add the dispatch-engine page to `goal.docs` (or state that its revert is verified in PH-03 and outside AC-04), and make PH-04-S01's agents-and-commands action name the residual disclosure or record the AC-04 narrowing.

7. [minor] cross_artifact_consistency — `tests/checks/seat-prompts-name-state.test.ts` header (lines 1-3).
   Gap: The header says "AC-04 / PROOF-04 / TC-03"; revision 43 maps TC-03 to AC-03 / PROOF-03. The traceability comment now points at the page criterion instead of the seat-prompt criterion.
   Suggested remediation target phase: test_planning
   Suggested fix: Correct the header to AC-03 / PROOF-03 / TC-03.

8. [minor] decision_capture — TDR-0089 traceability, contributors and References (lines 31, 100, 231, 458).
   Gap: The record still cites "contract revision 10" with AC-01..AC-05, PROOF-01..PROOF-05 and TC-01..TC-04. Revision 10 is historical and the current contract is revision 43 with AC-01..AC-04, PROOF-01..PROOF-04, TC-01 and TC-03; the References line gives the reader no current pointer.
   Suggested remediation target phase: specification
   Suggested fix: Point the References at revision 43 and label the revision-10 description explicitly as the pre-narrowing state.

9. [minor] cross_artifact_consistency — contract `title`.
   Gap: "A lane reads, greps and edits only inside its checkout" overclaims reads: VFACT-19 shows a shell `find /` reading an external file. The goal statement is correctly scoped to the tools; the title is not.
   Suggested remediation target phase: specification
   Suggested fix: Retitle to the tool-scoped claim, e.g. "A lane's read, grep and edit tools refuse a path outside its checkout", and keep the residual statement in the goal.

10. [minor] plan_doc_update_coverage — `doc/spec/features/feature-harness-adapters.md` frontmatter summary (line 9).
    Gap: The summary names "the declared shell, glob and list residuals tracked by #468" but omits the tool-call bound's live-source residual, which AC-04 requires the page to state.
    Suggested remediation target phase: delivery_planning
    Suggested fix: Add the bound's live-source residual to the summary beside the other three.

11. [nit] cross_artifact_consistency — contract `goal.interfaces` ids.
    Gap: API-01, API-02 and API-03 are zero-padded; the two removal interfaces are API-4 and API-5.
    Suggested remediation target phase: specification
    Suggested fix: Renumber them API-04 and API-05.

## What Passed (the narrowed claims that are sound)

- **AC-01 state-root and per-seat edit clauses are truthful and testable.** The
  eight agent lists were read directly: exactly `readiness-reviewer`,
  `review-feedback-applier`, `reviewer` and `toolsmith` declare
  `{action: edit, resource: "*", effect: allow}`; `external-researcher` and
  `image-generator` declare `edit`/`*`/`deny`; `ceo-assistant` and `pr-manager`
  declare no edit allow. TC-01 evaluates the committed rules plus each of the
  eight lists, and the four-seat split is load-bearing. The delivered read,
  grep and edit arms are the only claimed class; no glob, list or shell arm is
  modelled.
- **AC-02 covers exactly the delivered arms and is a legitimate manual merge
  obligation.** It exercises external `grep`, `read` and `edit`, and an
  in-worktree `read`, `grep` and `edit`, with session continuity recorded in
  pm-notes and the PR body. PROOF-02's `requiredForMerge: true` is consistent
  with OQ-03's "before the pull request" default; the grep arm is live-confirmed
  and the read/edit arms are the disclosed assumption the manual check confirms.
- **The narrowed tests are green as data.** `bun test` on
  `tests/checks/harness-lane-containment.test.ts` and
  `tests/checks/seat-prompts-name-state.test.ts` reports 26 pass / 0 fail
  (21 + 5). Every one of the 24 agent definitions and the built lifecycle prompt
  carry the verbatim state stanza and the no-outside-search sentence.
- **The changeset matches a no-config-key change.** The committed changeset no
  longer describes the bound as delivered; it states read/grep/edit containment,
  the state stanza and the #468 residuals. The lockstep minor bump across the
  five fixed packages matches `.changeset/config.json`'s `fixed` group; the only
  package source change is the additive state sentence in
  `packages/core/src/domain/dispatch-prompt.ts`.
- **The bound is gone from tracked source.** No `lane.tool-call-bound`,
  `toolCallBound` or `runningToolCall` reference remains in tracked
  `packages/*/src`, `tests` or `scripts`; only residual disclosures and TDR D4
  name it. The stale `packages/core/dist` declaration is git-ignored and not
  delivered.
- **The worked pages are narrowed.** `engine-first-operations.md` states nine
  limits with the shell/glob/list/bound evidence; `feature-config-layer.md`
  declares no containment key; `feature-state-layer.md` and the migration guide
  state the default-root-only allow and point at the harness-page evidence;
  `preflight` passes 7 checks with 0 misses.

## Non-Blocking Observations

- The phase ledger (`jaiship phase list GH-427`) contains no `delivery` entry,
  while the branch carries the PH-01..PH-04 commits and pm-notes claims them
  completed. The ledger and the delivery evidence should be reconciled when the
  narrowed delivery is re-run; it does not by itself change the verdict.
- `doc/spec/features/feature-dispatch-engine.md` is not named in `goal.docs`,
  which is why the malformed frontmatter (finding 5) is outside AC-04's
  "named by the goal" scope. Fixing the coverage closes that hole.
- `chg-GH-427-pm-notes.yaml` still records the wider-scope TC-01 "29 pass" and
  the wider-scope PH-01..PH-04 evidence. The append-only notes are history; the
  narrowed delivery must record its own TC-01/TC-03 green split.

No finding is persistent: the previous iterations' findings concerned the
withdrawn wider scope and are not carried forward.

## Mechanical Evidence

- The narrowed pages and changeset landed at `597aaf52a` during this review. The
  capsule's own `verify` evidence records a lint gate outcome at that head with
  `paths: fail` / `change.ref.unresolved` (sequence 106) and a passing preflight
  (sequence 107); the working tree's uncommitted `events.jsonl` change is that
  concurrent verify append, not a readiness-review write.
- `plan validate GH-427`: `verdict=valid`, `artifact=yaml:chg-GH-427-contract.yaml`,
  `tier=full`, `readyForDevelopment=true`.
- `jaiship lint change GH-427`: **`verdict=fail`**, exit `1`, `reachedStep=paths`
  (finding 1), at head `597aaf52a`.
- `jaiship preflight GH-427`: `verdict=pass`, 7 checks, 0 misses; proposes the
  four reconciled spec pages plus `feature-dispatch-engine.md`.
- `contract show GH-427`: revision 43, 4 criteria, 4 proof obligations, 2 tests,
  4 work phases.
- `bun test tests/checks/harness-lane-containment.test.ts tests/checks/seat-prompts-name-state.test.ts`:
  26 pass / 0 fail.
- `bash scripts/.tests/test-doc-distribution.sh`: pass (96 docs), which is why
  the malformed dispatch-engine frontmatter is not caught by the declared gate.
- `node -e 'YAML.parse(...)'` on `feature-dispatch-engine.md`: `Unexpected
  double-quoted-scalar at node end` (finding 5).
