# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-660
Date: 2026-12-26
Pause Required: no

Reader: readiness-reviewer (pre_code_read, round 2)
Contract: revision 5 (787bb95d7 set rev 4, 0b20ce1e2 revise rev 5); bundle sha256:55faad339d22aab12a403d39fd1ca5c7f73209d62a87f22a4dbf87693ad28458
Tree read: d3d6abc7b (branch feat/GH-660/provision-gate-battery-cap-into-lane-worktrees, base main-tools 699f0e1e5ca911d60bc6217044ec6b8861d402ed)
Re-review base: round 1 read revision 3 at tree 9025d3853 (readiness-iter-1.md).
Scope: targeted re-review of the delta that answers RFIND-01 (system_spec_consistency) and RFIND-02 (plan_code_area_coverage). The delta was read as a structural diff of the stored contract (rev 3 -> rev 5): changed leaves are AC-05/AC-06/AC-08, DEC-02/DEC-04/DEC-05/DEC-07, VFACT-01/VFACT-03/VFACT-05, goal.scope.in[0]/[2]/[3], API-1..API-4, notes, PROOF-01/12/14/15/17/20, TC-01/02/07/11/16/20, PH-01..PH-04 goals/steps/paths and the regenerated impactAnswers. Because that delta changes interfaces, an assumption and a risk, the touched facets were re-evaluated; facets it does not touch inherit round 1 and were not re-read.
Shape: phased (4 phases, PH-01 acceptance-author first); flags active: contract, first-of-a-kind, thin-coverage, security, irreversible.
Settled by PM and left alone: RFIND-03..RFIND-07 (accepted).
Lifecycle: the fold is at `delivery` (as in round 1); `jaiship review rounds allowed GH-660 --reader pre-code-reader --round 2` answered allowed=yes (material_findings=2, ceiling=3).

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

Notes: round-1 RFIND-01 and RFIND-02 no longer stand at revision 5 (evidence below), so the two facets
that failed in round 1 pass. Round 2 raises no material finding. Two non-material findings are
recorded (RFIND-08 useful, RFIND-09 cosmetic); they fail no facet and earn no further round.

## Reproduction

Established on this tree (reads and read-only commands):
- Ticket read with `gh issue view 660 -R juliusz-cwiakalski/agentic-delivery-os --json number,title,state,labels,milestone,body,comments` (OPEN, change/priority:high, M6, two owner comments); the ticket asks for the validated integer projected at admission, refusal on conflict/unsafe target, atomic ignored 0600 write, missing override keeping the default, CI eligibility and in-checkout semantics unchanged, and observability naming overlay presence and path only.
- `jaiship context bundle GH-660 --for pre-code-reader --ref GH-660` reports shape=phased, revision=5, size=42499B, missing none; all eight sections fetched with `jaiship context get --section <id> --role pre-code-reader`.
- `jaiship plan validate GH-660` prints `verdict=valid artifact=yaml:chg-GH-660-contract.yaml tier=full readyForDevelopment=true`.
- `jaiship review finding list GH-660`: RFIND-01 and RFIND-02 `resolved` (contract-author notes at events 37-38), RFIND-03..07 `accepted`/settled.
- Contract delta: `git show 9025d3853:<contract>` compared with the working copy by a YAML leaf diff (added 83, removed 46, changed 83 leaves; most are the reordered impactAnswers).
- `bun test tests/behaviour/config-sources.test.ts tests/checks/ignore-rules.test.ts tests/checks/secret-read-boundary.test.ts tests/structure/port-contract-inventory.test.ts tests/structure/content-inventory.test.ts` -> 96 pass, 0 fail, 480 expects (22.75s).
- Could not reproduce end-to-end admission (no source or contract edits, no git writes); the admission and engine paths were established by the source reads cited below.

## Prior findings re-checked

1. RFIND-01 (system_spec_consistency) — resolved at revision 5.
   - Prior-identity ordering is grounded in the delivered adapter: `packages/adapters/src/file/config-source.ts:117-118` (CI fact, root), `:177-180` (`priorFileFor` only when a root and `priorConfigurationDirectoryName` are defined), `:182-204` (current file first; the prior file is probed for existence and read only when current is absent; `missing` otherwise), `:216-226` (selected-config > ci-disabled `ci && !enableProjectLocalConfig` > no-git-root > missing). VFACT-01, DEC-02, API-2 and goal.scope.in[0] now state exactly this.
   - It matches the current spec: `doc/spec/features/feature-config-layer.md:58-69` (row 65: current -> prior -> missing, current wins, prior read only when current is absent, `selected-config` skip, strictly read-only fallback), and the `jaiship` bin declares the pre-freeze prior name, so the prior candidate is a live production case.
   - Production eligibility inputs are grounded: `packages/cli/src/production.ts:4360-4370` (`priorNames` from `invocation?.priorWorkingName`), `:4507` (`gitRootForConfig` = `findGitRoot(cwd, nodeRepositoryIo())`), `:4516-4533` (`acquireProjectConfiguration`: `runtimePlatform()`, `homeDirectory`, `environment`, optional `gitRoot`, enable system/user/project-local true, `brand.configDirectoryName`, optional `priorConfigurationDirectoryName`, `localFs`, no `explicitProjectRoot`, no `selectedConfig`). VFACT-03, AC-06, DEC-02 and API-3 name that exact set.
   - CI and selection semantics stay unchanged: the admission read mirrors `acquireProjectConfiguration`, so a lane resolves what the invoking checkout's delivery runtime resolves; the `config` inspection surface (`packages/cli/src/edge.ts:6518-6560`) is not edited, and no other CI branch exists in production.ts, edge.ts, index.ts or entrypoint.ts (grep `.CI` finds none).
   - The updated proofs are realizable: PROOF-01/TC-02 (prior read and shadowing) over an injected counting `fs`; PROOF-14/TC-07 (injected ci-disabled and selected inputs) over `FileAcquisitionInput` members `enableProjectLocalConfig` and `selectedConfig` (`config-source.ts:34,37`); PROOF-15/TC-16 production CI=true through the injected `facts.environment` (`production.ts:4340`; harness `tests/behaviour/dispatch-production-worktree.test.ts:316-321`) and a declared prior identity through the composer's second argument `(brand, invocation)` (`production.ts:4339,4361`; any valid working name resolves at `packages/core/src/branding/index.ts:108-138`); disable-worktrees at `production.ts:10633`. AC-08/PROOF-20/TC-20 pin the same statements inside the declared PH-04 paths.

2. RFIND-02 (plan_code_area_coverage) — resolved at revision 5.
   - The admission fact has a home: `DispatchWorktreeProvisioning` is declared in `packages/core/src/app/dispatch.ts:454-467`; the port is called at `:1380`, refusal maps at `:1381-1392`, the success result is built at the single site `:1801` with `provisionedWorktree` (`:1391-1394`) in scope, so widening the success and deriving the warning need no new export.
   - Export and inventory impact is accounted for: `packages/core/src/index.ts:88,92` and `packages/core/src/app/index.ts:132,136` re-export both types by name (no barrel edit); the v1 inventory walks only `packages/core/src/contracts` (`tests/structure/port-contract-inventory.test.ts:23-73`) and the content inventory tracks only executable exports (`tests/structure/content-inventory.test.ts:576-584`), so a type widening needs no entry. API-1, API-3 and DEC-05 say exactly this.
   - Phase and proof: PH-03 paths and PH-03-S01 (action and paths) declare `packages/core/src/app/dispatch.ts` and `packages/cli/src/commands/dispatch.ts` (write/modify); PROOF-12/TC-11 assert the worktree-success overlay fact consumed by `runDispatch` and the present/unchanged/absent warning; AC-05 names the fact and the channel.
   - The channel exists: `packages/cli/src/commands/dispatch.ts:765` returns `{ data }` only today; `packages/cli/src/output/serialize.ts:81,114-116` writes warnings to stderr in every mode; `packages/cli/src/index.ts:748-754,1085` forwards command warnings. The other consumers use the core type or an optional member (`packages/cli/src/edge.ts:9560-9562`; `tests/behaviour/dispatch-worktree-lifecycle.test.ts`, `tests/behaviour/dispatch-failure-worktree-cleanup.test.ts`), so no undeclared file must change, and no dispatch test asserts an empty stderr after a provisioned dispatch (grep).

New material gaps introduced by revision 5: none found.

## Findings

1. [useful|minor] system_spec_consistency — contract#AC-08, PROOF-20, TC-20, PH-04-S01 (RFIND-08, `contract`)
   Gap: AC-08, PROOF-20, TC-20 and PH-04-S01 put "exact production eligibility inputs (enableProjectLocalConfig true, ...)" into `doc/spec/features/feature-config-layer.md`, a page that already states three times that repository-local is `ci-disabled` under CI=true (lines 76, 150, 509-510; those statements describe the `config` inspection surface — `tests/behaviour/provider-config-precedence.test.ts:990-1002`, TC-CFG-007), while the delivery composition enables the layer unconditionally (`packages/cli/src/production.ts:4522-4524`; `packages/adapters/src/file/config-source.ts:219`). Written unscoped, the GH-660 sentence that production under CI=true still reads and projects an eligible override reads as a contradiction on the same page.
   Suggested remediation target: contract (PH-04-S01, TC-20 wording)
   Suggested fix: name the surface — the lane-admission read mirrors the delivery composition's acquisition, which enables repository-local independently of CI, unlike the `config` inspection CI defaults — and leave the earlier pinned statements untouched.

2. [cosmetic|nit] cross_artifact_consistency — contract#PH-02 goal vs PH-02 paths, PH-02-S01, PH-02-S02 (RFIND-09, `contract`)
   Gap: the PH-02 goal says "export through file/index, register every new executable export in the content inventory without barrel or export-name changes", contradicting PH-02's own paths and steps, which add re-exports to `packages/core/src/contracts/index.ts` and `packages/adapters/src/file/index.ts` and new export names in `config.ts` and `config-source.ts`; the clause describes the PH-03 widening of `packages/core/src/app/dispatch.ts` (API-1, API-3).
   Suggested remediation target: contract (PH-02 goal)
   Suggested fix: move or reword the clause so it names `dispatch.ts` and PH-03.

## Findings commit

`jaiship review finding add-batch GH-660 --round 2 --reader pre-code-reader --from-file readiness-iter-2-findings.yaml`
appended two findings (RFIND-08 useful, RFIND-09 cosmetic) at commit afee5e3cc87e691e9913f91eaf896d17c8e57103.
The round verdict is recorded separately through `jaiship review verdict GH-660 --reader pre-code-reader --round 2 --verdict pass`,
which is also the write that moves the resolved RFIND-01 and RFIND-02 to closed.
