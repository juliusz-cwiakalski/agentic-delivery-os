# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-517
Date: 2026-12-13
Pause Required: no

Bundle: revision 9, sha256:20c1ebafade08b465780d1412a428d660705050c726afb494f077f6a91a10e00
Base: main-tools (merge-base 5814453); branch `fix/GH-517/lifecycle-finalization-durability`
Shape/flags: phased / contract, thin-coverage, protected-path, irreversible
Plan artifact: `yaml:chg-GH-517-contract.yaml` (`plan validate`: valid, full, readyForDevelopment true)
Round: 3 (ceiling, allowed with `--goal-changed`; the raise recorded at `c2471c58e`).
Delta read: rev7 (iter-2) -> rev8 `db437f7c0` (goal, criteria, facts, decisions, proofs, work: DEC-09, DEC-10, AC-02, AC-10, PROOF-02, PROOF-13, TC-12, API-2, API-7, VFACT-23..26) -> rev9 `b179e9f69` (flags: RSK-08); reopen `54f3d4df6`. Targeted at RFIND-01, RFIND-09, RFIND-10; no facet the delta does not touch was re-evaluated.

## Reproduction (read-only)

| Command / read | Established |
|---|---|
| `jaiship context bundle GH-517 --for pre-code-reader --ref GH-517` | revision 9, `missing: none`, all sections served. |
| `jaiship review rounds allowed GH-517 --reader pre-code-reader --round 3` / `--goal-changed` | `allowed=no` without the goal change, `allowed=yes` with it; material_findings=1, ceiling=3. |
| `jaiship review finding list GH-517` | 11 findings; RFIND-01/09/10 open before this read. |
| `packages/cli/src/production.ts:10440-10691` | the fold facts read capsule events, the handover store, phase commits, pm-notes `requestOpen` and docs-on-disk; `definitionOfDoneMet` is `fold.completed.includes("dod")` and `gatesGreen` is `production.ts:10572`. No fact reads the verify-change pm-notes ledger, so `pr` is reachable without eleven pm-notes phases. |
| `packages/cli/src/commands/verify.ts:185-238`; `packages/cli/src/index.ts:662-684` | the verify definition declares `flags: ["--head"]`, `requiresValue: ["--head"]`, `positionals.max: 2` and dispatches `gates`/`--head`; an undeclared flag is refused at the parser (`unknown flag`) before any handler, and `acceptsAnyFlag` is not set. |
| `packages/cli/src/edge.ts:6685` | `createVerifyCommandDefinition` is composed only there; the flag list and dispatch live in `verify.ts`. |
| `packages/cli/src/commands/verify-gates.ts:483-545` | the gates handler is reached only through that dispatch; a new mode needs a registered flag and a dispatch branch. |
| `tests/structure/content-inventory.test.ts:3417-3423` | the per-file executable allowance pins `cli/src/commands/verify.ts` to one export and `verify-gates.ts` to exactly three; an undeclared new export fails the check. |
| `packages/cli/src/help.ts:490-520` | the verify and verify-gates entries declare `--head` as the one option. |
| `packages/core/src/domain/lint-change.ts:869-925` | a diff path outside every declared path is a finding `change.paths.out-of-scope` ("the diff touches <path> outside every declared path"), not a warning. |
| `packages/core/src/contracts/merge.ts:42-46`; `packages/core/src/domain/merge-gate-set.ts:198-216` | the gate-set schema-version set is the one merge identity; a config declaring any other version is refused. |
| `packages/core/src/domain/merge-transaction.ts:249,1355`; `packages/cli/src/edge.ts:2031` | the merge reads `readMergeGateVerifications` (state-registry `merge.gate-verification` records) and nothing from the capsule. |
| `packages/core/src/domain/merge-freshness.ts:89-110` | freshness compares the recorded identity to the effective gate set, so a `delivery.quality-gates.v1` record can never satisfy it. |
| `packages/adapters/src/file/capsule.ts:243-253`; `packages/core/src/domain/capsule.ts:160-176` | a duplicate `eventKey` answers `{ok:true, appended:false, reason:"duplicate"}`; a duplicate key in the file is a parse failure, so the check must precede the append. |
| `packages/core/src/domain/contract-write.ts:1912-1928`; `packages/cli/src/commands/workflow.ts:440-466` | a no-change classify is a replay and appends nothing; `workflow reopen` writes payload `{phaseId, operation:"reopen", outcome:"landed"}` with `State:`/`Reason:` in the commit body. |
| `package.json scripts.check`; `.jaiship/config.yaml verify.suite-map.local` | the aggregate chains lint, format, typecheck, guards, test, boundaries and exports-parity; the declared local set is a subset (8 ids) of those steps. |
| `packages/cli/src/commands/verify-gates.ts:626-701`; `.opencode/agents/pm.md:339,458` | only `--head` polls to `lane.ci-wait`; the pm tail orders the head read before the PR. |

Could not reproduce: a live `verify gates --quality-gates` run (the mode does not exist on the base) and the merge transaction over a real lifecycle outcome (the mode cannot write one yet). Both are recorded where they bear on a finding.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

A facet fails only on a `material` finding.

## Findings

1. RFIND-11 [material|major] plan_code_area_coverage / cross_artifact_consistency — contract `work.phases[PH-01].paths`, `API-2`, `AC-02`, `PROOF-02`
   Gap: PH-01 changes `verify-gates.ts`, `production.ts`, `workflow.ts`, `workflow-state.ts` and `contracts/verify-gates.ts`, but not `packages/cli/src/commands/verify.ts`, the file that declares the verify family's flags and dispatches a gates subcommand. The parser refuses an undeclared flag before any handler (`index.ts:679`), `acceptsAnyFlag` is not set on that definition (`verify.ts:192-195`), and the definition is composed only at `edge.ts:6685`, so `verify gates <ref> --quality-gates` is refused as `unknown flag` and the mode DEC-09 depends on is unreachable. The same undeclared surface carries the `--help` entry (`help.ts:495-520`) and the export allowance that a new handler forces (`tests/structure/content-inventory.test.ts:3419-3423`). Because the lint classifies any diff path outside the declared set as `change.paths.out-of-scope` (`lint-change.ts:905-918`), the implementation's own diff fails `lint change` and the preflight that reads it, so the change cannot deliver as written; and PROOF-02's "the real command" positive arm cannot hold while the flag is unregistered, whatever the handler suite proves.
   Suggested remediation target: contract
   Suggested fix: add `packages/cli/src/commands/verify.ts` and `packages/cli/src/help.ts` to PH-01's paths (and `tests/structure/content-inventory.test.ts`, or place the new mode in an existing handler export so the allowance is unchanged), state the flag registration and dispatch in PH-01-S01, and have PROOF-02/TC-02 drive the composed command definition rather than the handler alone.

## Closures verified this round

- RFIND-01 resolved by DEC-09: the recorder is a real command with a separate identity, `gatesGreen` widens at `production.ts:10572`, the fold facts never read the verify-change ledger, and the merge transaction reads only fenced `merge.gate-verification` records (`merge-transaction.ts:1355`, `edge.ts:2031`) whose identity is config-restricted to `delivery.merge.gates.v1` (`merge-gate-set.ts:198-216`, `merge-freshness.ts:89-110`), so the separation proof is structural, not injected. AC-10/PROOF-13/TC-12 and NG-01/NG-04/NG-07 keep merge authority untouched and no merge source path is declared. PROOF-02 now names the real composition, the appended event, the real fold to `pr` and a base with no such mode (`expectedOnBase: red`). The residual is the command-surface omission, raised once as RFIND-11.
- RFIND-09 resolved by DEC-03/API-1/AC-06/PROOF-06/PH-03-S02: the reopen carries the delivered `phase.transition` payload only, no capsule path is declared and no undeclared key is written; the append primitive answers `appended:false` on a duplicate `eventKey` and classify replays a no-change confirmation, so the per-confirmation key is deterministic and a replay is append-free; the reason lives in the landing commit body, matching the delivered `State:`/`Reason:` body; DEC-05/AC-08 drop `feature-event-taxonomy` from reconciliation and no criterion or proof claims a projection reason.
- RFIND-10 resolved by DEC-10: the recorder reads no CI and adds no wait, the PR tail keeps the single `--head` read bounded by `lane.ci-wait` and ordered before the PR (`pm.md:339`), no step runs a non-head battery before CI, and the merge battery stays the CI authority with its own freshness refusal (`merge-freshness.ts`), so no pre-CI non-passing outcome is claimed or left dangling.

## Next

`@pm` reopens `contract` with `jaiship workflow reopen GH-517 contract --reason RFIND-11`; `@contract-author` declares the command surface in PH-01. The round ceiling is reached: a further round needs an escalation the tool allows, and this round already carried a material finding.

Tool state: RFIND-11 open material; RFIND-01, RFIND-09 and RFIND-10 resolved this round (closed by the verdict close); RFIND-02/03/05/06/07/08 already closed. Definition of Done: not met.
