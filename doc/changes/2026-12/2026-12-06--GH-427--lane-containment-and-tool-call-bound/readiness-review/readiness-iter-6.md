# Readiness Review Iteration 6

Verdict: NOT_READY
Work Item: GH-427
Date: 2026-12-09
Pause Required: no

Finding counts: critical 0, major 1, minor 2, nit 1.

This is the second readiness pass on the narrowed scope (CEO-D-197: read, grep and
edit containment plus the seat state-location stanza; shell, glob, list and the
tool-call bound's live source are #468 residuals). `plan validate GH-427` names the
contract as the plan source (`verdict=valid`, `artifact=yaml:chg-GH-427-contract.yaml`,
`tier=full`, `readyForDevelopment=true`), so the contract's `work` section is the
plan under review.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [major] cross_artifact_consistency — `doc/decisions/TDR-0089-lane-containment-committed-permission-and-tool-call-bound.md` Evidence row line 263, Confidence Rating line 453, Implementation Plan step 4 line 439, and `doc/decisions/00-index.md` line 271.
   Gap: The governing record still says the external `read` and `edit` arms are an
   `ASSUMPTION` — "the live check confirmed `grep`, not `read` or `edit` separately"
   (line 263) and "the external `read` and external `edit` arms are documented
   pre-checks, not separate live probes" (line 453) — and its implementation plan
   still schedules the manual check "in a scratch worktree" expecting "a refusal
   naming the directory" (line 439). The contract's own committed evidence refutes
   this: `VFACT-21`, `AC-02`, `PROOF-02` and `OQ-03` (contract revision 46) and the
   pm-notes record at tip `33c5fe894` state that all four external attempts — read
   of `/etc/hosts`, grep of `/etc`, edit of an existing external home file, write of
   an absolute external path — were exercised in a lane session rooted at the lane
   worktree and each refused with `Permission denied: external_directory` and a
   header naming the target path, with no literal directory string printed. The
   index row repeats the stale claim ("the denial names the external directory" and
   "the live check confirmed grep, not read or edit separately"). The governing
   record and the contract therefore disagree on what is proven and which root was
   used; a reader of the durable record would understate the delivered evidence and
   expect a method the harness could not use.
   Suggested remediation target phase: specification
   Suggested fix: Amend TDR-0089 (and its index row) through `@decision-advisor`:
   move the read/edit row to `FACT` citing the 2026-12-08 check at tip `33c5fe894`,
   replace the "not separate live probes" sentence in the Confidence Rating, and
   change Implementation Plan step 4 to the lane worktree plus the class-and-target
   refusal wording; keep `status: Proposed` and the owner's pull-request acceptance.

2. [minor] cross_artifact_consistency — TDR-0089 lines 31, 100, 231, 458 and contract `DEC-05` line 77.
   Gap: The record still prints "contract revision 43 (current)" and "API-4 and
   API-5", while the contract is revision 46 with `API-04`/`API-05` (the iter-5
   padding fix landed only in the contract). `DEC-05` also says the record was
   "amended at commit `574fc3914`", while the cross-reference and wording
   amendments landed at `568f70750` and `2293bee6e`. Every identifier still
   resolves; the pointers are stale, not broken.
   Suggested remediation target phase: specification
   Suggested fix: Refresh the revision pointer to 46, the interface ids to
   `API-04`/`API-05`, and `DEC-05`'s amendment commit to the latest amendment.

3. [minor] system_spec_consistency — `doc/spec/features/feature-harness-adapters.md` line 78; `doc/spec/features/feature-state-layer.md` line 59; `doc/guides/migrating-to-per-repository-state.md` line 138.
   Gap: The pages still phrase the denial as "names the external directory boundary
   (`<dir>/*`)" and "denied there with the external directory named", while the
   reconciled contract goal, `AC-01` and TDR `D1`/C-1 wording is precise: the
   refusal carries the `external_directory` permission class and the tool's failure
   header names the target path, and the permission message prints no literal
   directory string. The page wording conflates the rule resource with the printed
   message and is the one place the refuted "names the directory" shorthand
   survives.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Reword the three page sentences to the class-plus-target-path
   wording, or state explicitly that `<dir>/*` is the rule resource rather than text
   printed in the message.

4. [nit] cross_artifact_consistency — contract `work.phases[2]` (PH-03) goal line 151.
   Gap: The goal says the two source files "sit at their committed shape", but the
   base..HEAD diff shows formatting-only edits to `packages/core/src/contracts/dispatch.ts`
   and `packages/adapters/src/harness/opencode-transcript.ts`. The paths are
   declared and `lint change` passes; "semantically unchanged" would be exact.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Say "semantically unchanged" (or name the format-only delta).

## Prior Findings — Closure

1. [critical] PH-03 net-zero paths / `lint change` fail — **CLOSED.** The three
   withdrawn bound files are absent at base and HEAD (net-zero, not declared);
   `lint change GH-427` answers `verdict=pass`, `reachedStep=measures`. PH-03 now
   declares only the reverted pages and the two formatting-only source paths.
2. [major] `.opencode/opencode.jsonc` header overclaim — **CLOSED.** The header now
   scopes the block to read, grep and edit and names shell, glob, list and the
   withdrawn bound's live source as #468 residuals.
3. [major] AC-04 evidence on every named page — **CLOSED.** All six `goal.docs`
   pages (harness-adapters, state-layer, config-layer, agents-and-commands, the
   operator note, the migration guide) now carry the four residuals with the
   reference-host evidence and #468.
4. [major] TDR manual-check pointer AC-03/PROOF-03 — **CLOSED for the pointer.**
   TDR lines 120, 151, 152, 445 now name AC-02/PROOF-02. The different
   TDR-vs-manual-evidence gap is finding 1 above.
5. [major] dispatch-engine doubled quote — **CLOSED.** The page is byte-identical
   base..HEAD, is not proposed by `preflight`, and its frontmatter parses.
6. [minor] `goal.docs`/dispatch-engine — **CLOSED.** The page is not in `goal.docs`,
   is not owed, and is net-zero.
7. [minor] TC-03 header — **CLOSED.** It now reads `AC-03 / PROOF-03 / TC-03`.
8. [minor] TDR revision-10 pointer — **PARTIALLY CLOSED.** Revision 10 is labelled
   pre-narrowing and the pointer moved to 43, but it is now stale at 46 and the
   `API-4`/`API-5` ids remain (finding 2).
9. [minor] contract title — **CLOSED.** "A lane's read, grep and edit tools stay
   inside its checkout".
10. [minor] harness-adapters summary — **CLOSED.** It now names the bound's
    live-source residual.
11. [nit] API id padding — **CLOSED in the contract** (`API-04`/`API-05`); the TDR
    restatement remains (finding 2).

## What Passed (the narrowed claims that are sound)

- **AC-02 and the manual evidence agree exactly on the four arms, the wording and
  the session root.** `AC-02`, `PROOF-02`, `OQ-03`, `VFACT-21` and the pm-notes
  record at tip `33c5fe894` all state: read of an external system file, grep of an
  external directory, edit of an existing external home file and write of an
  absolute external path each refused with `Permission denied: external_directory`
  and a header naming the target path; the external file unchanged and no external
  file created; an in-worktree read, grep and edit succeeding; the session
  continuing; the session root the lane worktree at the branch tip.
- **The removal is complete in tracked source.** No `lane.tool-call-bound`,
  `toolCallBound` or `runningToolCall` reference remains in tracked `packages/*/src`,
  `tests`, `scripts`, `.opencode` or the current-truth pages except the residual
  disclosures; the three withdrawn files are absent; the one stale
  `packages/core/dist` declaration is git-ignored and not delivered.
- **The narrowed tests are green.** `bun test` on
  `tests/checks/harness-lane-containment.test.ts` and
  `tests/checks/seat-prompts-name-state.test.ts` reports 26 pass / 0 fail; TC-01
  explicitly disclaims the glob, list and shell arms.
- **The plan is executable.** `lint change` pass (`measures`), `preflight` pass 7/7
  with 0 misses, `plan validate` valid / `readyForDevelopment=true`; every work
  path matches the base..HEAD diff (the change-artifact and decision-record paths
  are declared read, which `lint` accepts).
- **The residual disclosure is accurate on the contract side and every named page.**
  Shell (`find /` returns `/etc/passwd`), glob (silent, `0 matches`/`No files
  found`), list (no tool), and the bound's live source (`session_part` 0 rows,
  `session_message` 694,701) are consistent across the contract facts, TDR D3, the
  changeset and all six pages, each tracked by #468.
- **The release obligations are met.** The lockstep minor changeset covers the five
  fixed packages, the state stanza and regenerated `.ados-claude/` are present, the
  `security` acceptance fixture exists, and TDR-0089 remains `Proposed` for the
  owner's pull-request acceptance.

## Non-Blocking Observations

- `jaiship phase list GH-427` records only `clarify_scope`, `specification`,
  `test_planning` and `delivery_planning` complete; it has no `delivery` entry
  while the branch carries the PH-01..PH-04 commits and pm-notes claims them
  complete. Reconcile the typed phase ledger with the delivery evidence before the
  DoD check (phase 10); this does not change the artifact verdict.
- The pm-notes manual check quotes the external glob as "No files found" while the
  contract/`VFACT-17`, TDR and pages quote "`0 matches`". Both describe the same
  silent non-refusal; align the quotation when the TDR is amended.

## Mechanical Evidence

- `jaiship lint change GH-427`: `verdict=pass`, `reachedStep=measures`, 0 findings.
- `jaiship preflight GH-427`: `verdict=pass`, 7 checks, 0 misses; proposes the four
  reconciled spec pages only (not `feature-dispatch-engine.md`).
- `jaiship plan validate GH-427`: `verdict=valid`, `tier=full`,
  `readyForDevelopment=true`.
- `jaiship contract show GH-427`: revision 46, 4 criteria, 14 facts, 4 proof
  obligations, 2 tests, 4 work phases.
- `bun test tests/checks/harness-lane-containment.test.ts tests/checks/seat-prompts-name-state.test.ts`:
  26 pass / 0 fail.
- `feature-dispatch-engine.md` frontmatter parses (`YAML.parse` OK); the page is
  byte-identical base..HEAD.
- The three withdrawn bound files are absent; `packages/core/dist` is git-ignored.
- TDR-0089 at HEAD: line 263 `ASSUMPTION`, line 439 "scratch worktree ... naming the
  directory", line 453 "not separate live probes", lines 31/100/231/458 "revision
  43" and "API-4 and API-5"; `doc/decisions/00-index.md` line 271 repeats the stale
  read/edit claim.

No finding is persistent from iteration 5; finding 1 is newly introduced by the
manual evidence added to the contract after the TDR's last amendment.
