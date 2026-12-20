# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-597
Date: 2026-12-20
Pause Required: no
Reader: readiness-reviewer (pre-code reader), round 1
Contract: revision 3, bundle `sha256:ae25976c577d90885f45f6c7ecdc9f9bcdd4095d2b658982ccb69d220266fd18`, shape `phased`, flags `contract, thin-coverage, irreversible, protected-path`
Read at: branch `feat/GH-597/one-gate-battery-per-lane` at `f59e2d9c5`, base `main-tools` `092680a09`

## Facet Summary

- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: FAIL

A facet reports FAIL only on a `material` finding: RFIND-01 (spec_completeness, cross_artifact_consistency), RFIND-02 (test_traceability, dod_defined), RFIND-03 (spec_completeness, decision_capture, system_spec_consistency).

## Reproduction record

What the ticket reports: no engine guard refuses a second `verify gates` battery for a lane while one is unrecorded, and one orchestrator prompt still starts a battery itself.

| What was checked | Command or line read | Observed |
|---|---|---|
| Bundle and sections | `jaiship context bundle --for pre-code-reader --ref GH-597`, then `context get` for goal, facts, criteria, decisions, proofs, work, flags | revision 3, 8 sections, `ticket` missing from the bundle (tracker read not supplied); ticket read directly |
| Source ticket | `gh issue view 597 --json` and `--comments` (repo juliusz-cwiakalski/agentic-delivery-os) | OPEN, milestone M6, 4 acceptance criteria, one observability NFR, one retrospective comment (2026-12-19) |
| Sibling boundary | `gh issue view 582` | OPEN, not landed; no per-host cap exists in the tree |
| No guard in the merge battery | `packages/cli/src/commands/verify-gates.ts:167-226` (runtime), `:615-756` (handler), `:774-940` (quality handler), `:953-1029` (head handler) | no admission member, no second-call refusal; VFACT-01 and VFACT-12 hold |
| Battery starters | `grep createVerifyGates*Handler packages/**/src` | wired only at `packages/cli/src/commands/verify.ts:143, 297, 299` |
| Composition | `packages/cli/src/production.ts:6097-6120`, `packages/cli/src/edge.ts:1868, 1971` | no guard option; VFACT-02 holds |
| Held-open same-lane calls on base | `bun test --timeout 60000 ./doc/changes/.../.local/readiness-round1/repro.test.ts` (scratch in the per-change local scope; two `verify gates` calls for one lane, the first held open by a deferred injected read) | merge battery: second call exit 0, performed its work-item read and appended (2 records total); `--quality-gates`: second call spawned a second aggregate (spawns 2, 2 `gate.outcome`); no refusal in either mode |
| Cited suites on base | `bun test` over lifecycle, prompt-conformance, agent-role-conformance, doc-conformance, content-inventory, port-contract-inventory, changeset-additivity, corpus, persistence | 289 pass, 0 fail across 9 files; `contract-plugin-current` 19 pass |
| Plan and lint | `jaiship plan validate GH-597`, `jaiship lint change GH-597`, `jaiship workflow status GH-597` | valid; pass (warnings only: `ci-mirror-missing`, paths not started); state `pre_code_read` |
| Prior findings | `jaiship review finding list GH-597` | none before this round |
| Prompts | `.opencode/agents/pm.md:150, 162, 375, 466, 498`, `coder.md:85, 96-98`, `runner.md`, `.opencode/commands/run-plan.md:22` | VFACT-06 holds: pm.md:375 still starts the `--quality-gates` battery itself; no definition names the runner as the gate-battery starter |
| Docs and pins | `doc/guides/change-lifecycle.md:409-420`, `feature-agents-and-commands.md:58`, `feature-quality-gates-and-pr.md:48, 52`, `.opencode/README.md:64`, `agent-role-conformance.test.ts:342-356, 468-478, 504-514` | VFACT-05 holds; the pinned sentence carries stale anchors (RFIND-08) |
| Error row and envelope | `packages/core/src/contracts/error-table.ts:765-775`, `packages/cli/src/index.ts:658, 848-856, 1091-1096` | `verify.gates.unavailable` is `platform`, `retryable: false`, hint "Restore access to the named gate-evidence source"; the envelope accepts an explicit hint; a handler refusal persists nothing |
| Lock posture the contract cites | `packages/adapters/src/file/change-open-items.ts:117-150`, `packages/core/src/domain/change-lock.ts:5-8, 38-40, 61-69`, `error-table.ts:2220-2227` | `<hostRoot>/state/change-locks/<changeRef>.lock`, exclusive create, every file-system error reported as busy; refusal `retryable: true` with `ageMs` and `overStale`; `jaiship state --help` offers only `state fence recover` |
| Gates and release | `.github/workflows/ci.yml:24, 494`, `.changeset/config.json`, `.changeset/gh-581-static-checks-at-phase-end-minor.md` | `verify-claude-build` and `ts-aggregate` are CI jobs; five fixed packages; changeset shape matches |

Not reproduced: `pnpm check` itself (not run; the preflight record stands for it), a real multi-process race on the host file system (no production marker exists on base), and the ticket's measured 24-hour counts (taken from the retrospective, not re-measured).

## Findings

1. [material|major] spec_completeness, cross_artifact_consistency — contract#decisions.DEC-02, goal.scope.API-1, criteria.AC-02 (RFIND-01)
   Gap: the ticket's observability NFR ("the refusal and the unrecorded battery are named in the lane's record; the gate outcome keeps its existing payload") is traced nowhere. DEC-02 and API-1 decide the opposite (no verification record, no `gate.outcome`, no capsule event for the refused call), no criterion or proof carries the NFR, and no decision or non-goal records that disposition. Evidence: ticket body, Non-functional requirements; `packages/cli/src/index.ts:1091-1096` (failure telemetry only for `fallback.internal`).
   Suggested remediation target: contract
   Suggested fix: add a proof that the refusal is named in the lane's record, or record the opposite as an explicit, PM-acknowledged decision or non-goal (a capsule event would touch the data-flagged capsule contract) and reflect it in AC-02.

2. [material|major] test_traceability, dod_defined — contract#proofs PROOF-02, PROOF-03, TC-01, TC-02 (RFIND-02)
   Gap: proofs are narrower than the guarded surface in API-1 and DEC-01. Only the default merge battery is driven; the `--quality-gates` aggregate recorder (the load the ticket measures) and the member-set branch have no refusal proof. Release is proven only after a passing record, never after a red verdict or a terminal path that records nothing (`verify-gates.ts:703-706`, `:826-834`, `:836-842`, `:867-872`), though 21 of 22 outcomes in the ticket's data were red. The host-local marker and its edge and production wiring have no proof (PROOF-02 `notProven`), so an unwired seam or a never-released marker passes every proof. Evidence: base reproduction above (second call ran and appended in both modes).
   Suggested remediation target: contract
   Suggested fix: add refusal cases for `--quality-gates` and the member-set path, release cases after a red verdict and after an errored battery, a real-file-system marker test (acquire, second refused, release, re-acquire, never steal) and an assertion that `production.ts` and `edge.ts` compose the guard.

3. [material|major] spec_completeness, decision_capture, system_spec_consistency — contract#decisions.DEC-01, DEC-02, openQuestions.OQ-01 (RFIND-03)
   Gap: the marker's behaviour under failure is unspecified and its claimed parity is inexact. (1) A process killed mid-battery leaves the marker; OQ-01 defers to "operator removal", but no verb, path or planned doc names it, and the reused row answers `retryable: false` with a hint about restoring gate-evidence access (`error-table.ts:765-775`), so every later `verify gates` call for the lane is refused and its gates state can never complete. (2) Behaviour when the marker cannot be created or read is unstated; the sibling port reports every file-system error as busy (`change-open-items.ts:120-131`). (3) "Matching the delivered change-lock staleness posture" is not exact: the change-lock refusal is `retryable: true` and carries `ageMs` and `overStale` (`change-lock.ts:38-40, 61-69`; `error-table.ts:2220-2227`).
   Suggested remediation target: contract
   Suggested fix: amend DEC-01 and DEC-02 with orphan recovery (liveness, TTL, or a named recovery verb and path stated in the refusal and the verify-gates spec), fail-open or fail-closed on marker I/O failure, an explicit remediation hint naming wait-then-re-run (`index.ts:658`; precedent `workflow.ts:620-626`), age or stale facts as the change lock carries, and a proof for each.

4. [useful|minor] system_spec_consistency — contract#goal.nonGoals.NG-02, openQuestions.OQ-02 (RFIND-04)
   Gap: the boundary names only `verify gate-run`; the dispatch engine's open-lane sync leg also starts a per-lane gate run (`production.ts:11234-11245`; `pm.md:498`) and `/check` runs the aggregate directly.
   Suggested remediation target: contract. Suggested fix: name both in OQ-02 or NG-02 and bound the spec wording to `verify gates`.

5. [useful|minor] system_spec_consistency — contract#goal.scope.API-1, DEC-01 (RFIND-05)
   Gap: the marker is keyed by `changeRef` alone under a host-global root (`change-open-items.ts:145-150`); two clones on one host with colliding refs share one marker, contradicting "a different lane's marker is independent".
   Suggested remediation target: contract. Suggested fix: key by clone or repository plus ref, or state the namespace explicitly and bound the independence claim.

6. [useful|minor] plan_code_area_coverage — contract#work PH-01-S02, API-2 (RFIND-06)
   Gap: the contract does not say whether the admission seam is optional; a required member makes runtime literals in at least three test files undeclared write paths.
   Suggested remediation target: contract. Suggested fix: state that the seam is optional (absent means no guard) or declare the fixture paths in PH-01.

7. [useful|minor] plan_coverage — contract#work PH-01 step order (RFIND-07)
   Gap: the `thin-coverage` add-on "characterization tests first" is due at delivery (`jaiship brief change` lists it unmet; `change-brief.ts:413`), yet PH-01 orders the source change (S02) before its tests (S03).
   Suggested remediation target: contract. Suggested fix: have PH-01-S02 run the existing lifecycle, corpus, persistence and head-mode suites green before the edit and name them as the characterization.

8. [useful|nit] cross_artifact_consistency — contract#facts.VFACT-05, DEC-06, PROOF-05, PH-03 (RFIND-08)
   Gap: the conventions-run sentence ordered kept "verbatim in substance" carries false anchors (`change-lifecycle.md:420` cites "line 410", which is line 417, and `pm.md:459`, which is pm.md:466), repeated at `fixer.md:78` and `.ai/rules/testing-strategy.md:111` and pinned by `agent-role-conformance.test.ts:352-353, 474`; the contract also anchors it by line number although PH-03 edits above it.
   Suggested remediation target: contract. Suggested fix: anchor by phrase and correct the two references in the three files and their pins in the same change.

9. [useful|minor] process — ticket text (RFIND-09)
   Gap: "Risk surfaces: none of the owner surfaces" contradicts the ticket's own scope (`.opencode/agents/**` is protected, `.jaiship/config.yaml:261-265`; `.changeset/**` is irreversible, `:247-250`); the context map points the guard at `packages/core/src/app/dispatch-gate.ts`, which is the dual-run handover gate and starts no battery.
   Suggested remediation target: ticket and pm-notes (PM). No contract change: the contract touches neither file.

10. [cosmetic|nit] ac_quality — contract#criteria.AC-01 (RFIND-10)
    Gap: AC-01 bundles the prompt rule with the changeset's existence and the plugin's currency.
    Suggested remediation target: contract. Suggested fix: move the release-boundary clause to its own criterion or under AC-04.

11. [useful|minor] process — `review finding add-batch` (RFIND-11)
    Gap: ten or more findings in one batch render a 108-character `Findings` trailer over the 100-character cap (`registry.ts:148-165`, `message.ts:141`, `validate.ts:102-105`) and the batch fails as `fallback.internal` instead of a typed refusal; this round landed as two commits.
    Suggested remediation target: tooling. A ticket must be filed.

## Decision routing

- `change`: RFIND-01 (where the refusal is recorded), RFIND-03 (orphan recovery, I/O failure posture, refusal metadata) — contract decisions, no human input needed.
- No `system` or precedent-setting decision surfaced.
- No `needs_human_input`.

## Gate result

NOT_READY: three material findings (RFIND-01, RFIND-02, RFIND-03), all routed to the contract author. Next: `jaiship workflow reopen GH-597 contract --reason RFIND-01` (naming the blocking findings), then revise the contract and re-enter `pre_code_read`. A second round is earned by this round's material finding and must be requested with `jaiship review rounds allowed GH-597 --reader pre-code-reader --round 2` before it starts.

Commits landed by this round: `3435965dd` (RFIND-01 to RFIND-09), `15087daec` (RFIND-10, RFIND-11).
