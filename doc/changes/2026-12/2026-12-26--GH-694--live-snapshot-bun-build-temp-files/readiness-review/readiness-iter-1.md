# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-694
Date: 2026-12-26
Pause Required: yes

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Reproduction
- Ticket GH-694 read from GitHub (open, labels change/priority:high, head 0aacd3527 runs 51978814520 and 51978809538 exist and succeeded only after reruns; ticket reports untracked `.bun-build` files at repo root during TC-WRITE-006 and TC-SLA-028).
- Read `scripts/build-binary.ts` lines 127-139 (`bun build --compile` with `cwd: root`), `.gitignore` (`tmp/`), `tests/checks/artifact-self-containment.test.ts` (beforeAll build at ROOT, TC-BIN-062 writes and restores live `doc/00-index.md`), `tests/checks/artifact-identity.test.ts`, `tests/behaviour/contract-scope-bridge.test.ts` (TC-WRITE-006 `liveSnapshot`) and `tests/behaviour/board-corpus.test.ts` (TC-SLA-028 `gitStatus`).
- Ran `bun test --max-concurrency=1 tests/checks/artifact-identity.test.ts tests/checks/artifact-self-containment.test.ts tests/behaviour/contract-scope-bridge.test.ts tests/behaviour/board-corpus.test.ts` -> 31 pass, 0 fail, 400 expect() calls in 5.20s (matches VFACT-05).
- Ran `jaiship plan validate GH-694` -> valid, tier=full, readyForDevelopment=true; `jaiship preflight GH-694` -> pass, 8 checks, 0 misses.
- Ran `jaiship lint change GH-694` -> exit 1, `change.paths.out-of-scope` at `doc/00-index.md` (RFIND-63): branch diff f02d015..HEAD adds `<!-- dirty probe -->` to `doc/00-index.md` in commit b77b4ec1e (the live TC-BIN-062 probe was captured by a workflow commit), and events.jsonl seq 13 records the same lint fail at HEAD 0a4dff0d3.
- Ran `jaiship contract classify GH-694 --paths ... --role pm` -> proposes 10 flags and reports "escalation inputs: 2 mapped path(s) the contract does not flag": environment-bound `scripts/build-binary.ts`, irreversible `.changeset/gh-694-live-snapshot-bun-build-temp-files-minor.md`; nothing written.

## Findings
1. [material|major] cross_artifact_consistency — doc/00-index.md line 149 (commit b77b4ec1e)
   Gap: Stray committed dirty-probe edit `<!-- dirty probe -->` is outside every declared path and makes `jaiship lint change GH-694` exit 1 (`change.paths.out-of-scope`, RFIND-63); contradicts the contract's no-doc-change boundary (AC-04, NG-03) and would leave the change's lint admission gate failing. RFIND-01.
   Suggested remediation target: contract (PM branch hygiene: restore doc/00-index.md to merge-base content)
   Suggested fix: Restore doc/00-index.md to base content and re-run `jaiship lint change GH-694`.

2. [material|major] decision_capture — chg-GH-694-contract.yaml DEC-04 / pm-notes / flags
   Gap: DEC-04 says the contract leaves active flags empty and PM confirms/removes environment-bound before lint/preflight, but flags.active is ["contract"], `contract classify` still reports environment-bound (scripts/build-binary.ts) and irreversible (.changeset/**) as mapped paths the contract does not flag, and pm-notes calls path-sourced irreversible a history-only unconfirmed proposal; left as is the surface-mapped flags/add-ons (owner sign-off for irreversible) can be bypassed, and the contract rests on a false classification statement. RFIND-02.
   Suggested remediation target: contract
   Suggested fix: Dispose the mapped flags with the proper roles (PM confirms environment-bound with VFACT; owner answers irreversible for .changeset/**), record classification/removal events, correct DEC-04 and pm-notes, and re-run lint/preflight.

3. [useful|minor] test_traceability — tests/checks/artifact-identity.test.ts (PROOF-01/PROOF-02)
   Gap: AC-01's no-`.bun-build`-at-ROOT predicate is proven only by a PATH stub's simulated marker; PROOF-02's real builds check tracked-only identity (`--untracked-files=no`), so a real temp file left at ROOT would not fail any declared predicate. RFIND-03.
   Suggested remediation target: contract
   Suggested fix: Add a real-build post-check that ROOT contains no `.bun-build` file.

4. [useful|minor] cross_artifact_consistency — NG-04 vs PH-02-S01/PROOF-04
   Gap: NG-04 forbids a general live-tree snapshot helper while PROOF-04 requires an isolated-temp-repo mutation control over liveSnapshot, which is a local closure hardcoded to `process.cwd()`. RFIND-04.
   Suggested remediation target: contract
   Suggested fix: Clarify that locally parameterizing liveSnapshot with a root is allowed (or the control must call liveSnapshot itself).
