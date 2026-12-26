# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-666
Date: 2026-12-26
Pause Required: yes

Reader: pre-code-reader (round 1). Change shape `phased`, flags `contract`, `thin-coverage`; state `pre_code_read`.
Contract: `chg-GH-666-contract.yaml` revision 4. Bundle `sha256:b4c2488705795ba7d752a9be8f971aeaed141deb4337578bcb225c336dd6064e` (`missing: ticket — the tracker read was not supplied`).
Read at: branch `fix/GH-666/preserve-active-lane-worktrees`, HEAD `8bd267149`, merge-base with `main-tools` `699f0e1e5`.

## Reproduction record

Established (ticket read from GitHub `juliusz-cwiakalski/agentic-delivery-os#666`, OPEN, labels bug/change/priority:high, milestone `M6: Efficient change delivery`; `gh issue view 666 --json number,title,state,body,labels,milestone`):

- Ticket defect reproduces on this base: `reclaimFailedWorktree` in `packages/cli/src/edge.ts:9986-10013` gates cleanup only on `result.ok` and `provisioning.created === true`, then calls `removeWorktree` and a recursive `rmSync(..., { recursive: true, force: true })` fallback with no acquisition, ownership or active-record check.
- Ticket fact "the active-lane record is attempted after a session is obtained in `dispatch.ts`" holds: `packages/core/src/app/dispatch.ts:2002-2031` appends the active `dispatch.lane` record after session acquisition; `:1395-1400` stores `out.provisioning = { path, created }`; `:3305-3312` attaches it to the failure unchanged.
- Decisive extra fact verified: the engine appends a durable `dispatch.lane-worktree` record naming the worktree path **immediately after every successful `mode: "worktree"` provisioning and before any session** (`packages/core/src/app/dispatch.ts:1409-1434`; `doc/spec/features/feature-dispatch-engine.md:231`), when `ports.laneOwner` is present (production composition supplies it at `packages/cli/src/production.ts:11704`).
- Ticket fact "idle recovery in `production.ts` adds from `latest.baseRef ?? input.baseRef`" holds: `packages/cli/src/production.ts:10714-10760`; live/unobservable runs return `lane-worktree-missing`.
- Spec state holds: `doc/spec/features/feature-dispatch-engine.md:278-292` states "A failed run reclaims only what it created"; `:299-313` states the active missing idle arm re-creates the worktree at the recorded path "from the lane's recorded base".
- The four named suites exist and pass on this base: `bun test` counts 5 (`dispatch-failure-worktree-cleanup.test.ts`), 7 (`dispatch-resume-recovery.test.ts`), 37 (`dispatch-production-worktree.test.ts`), 16 (`dispatch-worktree-lifecycle.test.ts`), 0 failures each — matching VFACT-05.
- Contract inventory pin holds: `tests/structure/port-contract-inventory.test.ts` and `content-inventory.test.ts` exit 0 via preflight; `tests/fixtures/ports/v1-contract-inventory.json` enumerates `dispatch.ts` exports.
- Ownership/record facts verified: `DispatchAttemptRecord` (`packages/core/src/contracts/dispatch.ts:331-405`) has no worktree path field; only `DispatchLaneRecord` (`:797`) and `DispatchLaneWorktreeRecord` (`:1221`) carry `worktreePath`. `DispatchWorktreeProvisioning` (`packages/core/src/app/dispatch.ts:454-478`) refuses as `{ ok: false, code, detail }`; `runDispatch` (`:1386-1394`) flattens a provisioning refusal into a `dispatch.session.failed` summary string.
- Git seam verified: `packages/adapters/src/git/index.ts:150-230, 690-780` exposes detached `addWorktree({ path, baseRef })`, dirty-refusing `removeWorktree({ path, expectedHead })`, `listBranches`, `readBranch`, `readCheckout`, plus `listWorktrees` and `resolveRef`.
- Surface-map classification verified: `jaiship contract classify GH-666 --paths packages/cli/src/edge.ts,packages/core/src/app/dispatch.ts,packages/core/src/contracts/dispatch.ts,packages/cli/src/production.ts,tests/behaviour/dispatch-failure-worktree-cleanup.test.ts,doc/spec/features/feature-dispatch-engine.md,.changeset/gh-666-preserve-active-lane-worktrees-minor.md` reports escalation input "irreversible .changeset/gh-666-preserve-active-lane-worktrees-minor.md matches irreversible pattern .changeset/**" and confirms only contract/thin-coverage were active.
- Tool state: `jaiship plan validate GH-666` → `verdict=valid artifact=yaml:chg-GH-666-contract.yaml tier=full readyForDevelopment=true`; `jaiship lint change GH-666` → pass; `jaiship preflight GH-666` → pass (`proposes-doc=doc/spec/features/feature-dispatch-engine.md`).

Not established (gaps, not assumptions):

- No live production dispatch failure was replayed against a real host store; the defect is established from the source path and the suite fixtures. The suites' production-composition fixtures inject `provisionWorktree` directly and omit `laneOwner`, so they do not exercise the always-appended lane-worktree record on a failed dispatch (RFIND-01).
- Bundle ticket section was not supplied; ticket content was loaded directly from the tracker. All facts asserted by the ticket were re-read against code/spec on this base.
- Stale-claim sweep was a text search over `doc/spec`, `doc/guides`, `doc/quality`; `doc/spec/nonfunctional.md:189` and `doc/guides/engine-first-operations.md:406-418` were read, `doc/quality/test-specs/test-spec-dispatch-engine.md:117` was read (RFIND-08).

Commands run: `jaiship context bundle GH-666 --for pre-code-reader --ref GH-666`; `jaiship context get GH-666 --section {goal,facts,criteria,decisions,proofs,work,flags} --role pre-code-reader --ref GH-666`; `gh issue view 666 --repo juliusz-cwiakalski/agentic-delivery-os --json ...`; `jaiship plan validate GH-666`; `jaiship lint change GH-666`; `jaiship preflight GH-666`; `jaiship contract classify GH-666 --paths ...`; `jaiship review finding list GH-666`; `bun test` on the four named behaviour suites; code/spec reads. No source file was edited; no git write was run.

Writes made through tools: `jaiship review finding add-batch` landed RFIND-01..07 in commit `e5b19741b7eb57af90fb52799fd6819aea0ab4c8`; RFIND-04 (category `coverage`, routed to coder) was withdrawn in commit `a2ee677a0`; the corrected contract-routed finding was raised as RFIND-08 in commit `b9d169250`.

## Facet Summary

- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

A DoD is defined by the criteria and proofs and delivery is gated on it; its soundness gaps are carried by `ac_quality` (RFIND-02), `cross_artifact_consistency` (RFIND-01, RFIND-03), `plan_coverage` (RFIND-05), and `plan_doc_update_coverage` (RFIND-08). Every AC has at least one proof obligation (`test_traceability` PASS); the gaps in proof coverage are recorded under the owning facets rather than duplicated. `system_spec_consistency` passes because the contract's new behavior is reconcilable with the current spec; the stale current-truth claims outside the one declared doc are a documentation-update coverage failure (RFIND-08). `decision_capture` passes: DEC-01..04 and OQ-01/02 defaults sit in the contract and no TDR amendment is forced, while the owner flag decision is carried by RFIND-03 and the pause flag.

## Findings

Recorded through the review family: RFIND-01..07 in commit `e5b19741b7eb57af90fb52799fd6819aea0ab4c8` (RFIND-04 withdrawn in `a2ee677a0`), RFIND-08 in commit `b9d169250`. Count: 6 material (RFIND-01, 02, 03, 05, 08, and none else), 2 useful (RFIND-06, 07), 0 cosmetic. Blocking: RFIND-01, RFIND-02, RFIND-03, RFIND-05, RFIND-08.

1. [material|critical] cross_artifact_consistency — contract#AC-02 vectors 1-2, DEC-01, API-1, PH-02-S01; `packages/core/src/app/dispatch.ts:1409-1434`, `doc/spec/features/feature-dispatch-engine.md:231` — RFIND-01 (contract)
   Gap: The cleanup gate retains whenever any durable `dispatch.lane-worktree` record names the path, but the engine appends that record immediately after every successful worktree provisioning before any session. A fresh unowned pre-session failure therefore always carries such a record and can never take the AC-02 vectors 1-2 / DEC-01 / PH-02-S01 "remove through the dirty-refusing seam" arm; the injected cleanup fixtures omit `laneOwner` and PROOF-03 omits a production-composition fresh pre-session case, masking the contradiction. Multiple fixtures pass while the production composition never removes a fresh pre-session worktree.
   Suggested remediation target: contract
   Suggested fix: Define ownership so this attempt's own pre-session `dispatch.lane-worktree` record (e.g. matching `attemptId`) is not blocking evidence, or block only active lane records and records belonging to another ref/attempt; add a production-composition fresh pre-session failure case asserting dirty-refusing removal and a dirty refusal.

2. [material|major] ac_quality — contract#AC-02 vector 3, DEC-01, API-1, PROOF-02; `packages/core/src/contracts/dispatch.ts:331-405,797,1221` — RFIND-02 (fact)
   Gap: The criterion and proof require retaining when an "attempt record names the path", but `DispatchAttemptRecord` has no worktree/path field; only `DispatchLaneRecord` and `DispatchLaneWorktreeRecord` carry `worktreePath`. The vector is untestable as written without adding a record field that NG-04 forbids.
   Suggested remediation target: contract
   Suggested fix: Remove the attempt-record arm from DEC-01/API-1/AC-02/PROOF-02 or replace it with the durable records that actually carry a path.

3. [material|critical] cross_artifact_consistency — contract#flags.active, goal/AC-06, PH-05-S02; `.jaiship/config.yaml#surfaceMap.flags.irreversible`, `scripts/checks/surface-map.ts` — RFIND-03 (contract)
   Gap: The declared changeset write path `.changeset/gh-666-preserve-active-lane-worktrees-minor.md` matches the `irreversible` pattern `.changeset/**`; `contract classify --paths` reports the escalation input and only `contract` + `thin-coverage` are active. Once the changeset is added, the aggregate `surface-map` check (part of `pnpm check` / `ts-aggregate`, PROOF-08) fails `change.map.protected` for the unflagged surface, and the owner sign-off add-on is never materialized. Only the owner can confirm or remove `irreversible`.
   Suggested remediation target: contract
   Suggested fix: Route the owner decision: confirm `irreversible` via `jaiship contract classify GH-666 --confirm irreversible --role owner` (and retain the owner sign-off/rollback gate) or remove it with the owner's answer; pause for owner input either way.

4. [material|major] plan_doc_update_coverage — contract#goal.docs, AC-06, PROOF-07, PH-04/PH-05; `doc/guides/engine-first-operations.md:406-418`, `doc/quality/test-specs/test-spec-dispatch-engine.md:117`, `doc/spec/nonfunctional.md:189` — RFIND-08 (contract, re-raised from withdrawn RFIND-04)
   Gap: Only `doc/spec/features/feature-dispatch-engine.md` is declared and reconciled. `doc/guides/engine-first-operations.md:406-418` still says a missing active worktree is re-created "from the lane's recorded base"; `doc/quality/test-specs/test-spec-dispatch-engine.md:117` states the recovery arm and suite map without the identified delivery branch/recorded commit/refusals; `doc/spec/nonfunctional.md:189` repeats the old summary row. GH-528/GH-571/GH-576 precedent reconciles the guide and quality test spec.
   Suggested remediation target: contract
   Suggested fix: Add `doc/guides/engine-first-operations.md`, `doc/quality/test-specs/test-spec-dispatch-engine.md` and `doc/spec/nonfunctional.md` to `goal.docs`, AC-06/PROOF-07 and the PH-04/PH-05 paths and assertions, removing the stale recorded-base claim everywhere.

5. [material|major] plan_coverage — contract#AC-04, PROOF-05, DEC-02/DEC-03, API-2, PH-03-S01; `packages/core/src/app/dispatch.ts:454-478,1386-1394` — RFIND-05 (contract)
   Gap: The exported typed recovery refusal outcome `{ ok: false, path, code, reason }` has no wiring path. `DispatchWorktreeProvisioning` refuses as `{ ok: false, code, detail }` and `runDispatch` flattens it into a `dispatch.session.spawn-failed` summary string, with no additive failure-envelope field. PH-03 declares only `packages/cli/src/production.ts` and its test and no step updates the port type or failure envelope, so AC-04/PROOF-05's "typed refusal naming the path and closed reason" is unachievable or observable only as free text.
   Suggested remediation target: contract
   Suggested fix: Add the additive port/result wiring step and path (port refusal carrying `path`/`reason`, and the failure envelope's additive fields) to the phase that owns `packages/core/src/app/dispatch.ts`, and make PROOF-05 assert the typed members rather than substring matching.

6. [useful|minor] ac_quality — contract#API-1/API-2/DEC-02/AC-01/AC-02/AC-05, PROOF-01/02/06 — RFIND-06 (contract)
   Gap: The contract requires a "closed reason"/"closed code" for the cleanup remove/retain decision and disclosures but enumerates no closed cleanup reason vocabulary (only the recovery refusal reasons are named), so the exported cleanup outcome type and failure-summary assertions cannot pin exact closed tokens.
   Suggested remediation target: contract
   Suggested fix: Enumerate the closed cleanup retention/removal reason set beside the recovery refusal reasons.

7. [useful|minor] ac_quality — contract#AC-04, DEC-03, PH-03-S01, PROOF-05 — RFIND-07 (contract)
   Gap: "Recorded commit unavailable" does not say whether it covers a recorded head SHA absent or unresolvable in the local git object store as well as absent recorded head evidence; DEC-03/PH-03-S01 only map "no recorded commit resolves" and do not require verifying the SHA resolves before `addWorktree`, so an unavailable SHA would fall through to `worktree-add-refused`.
   Suggested remediation target: contract
   Suggested fix: State the object-store resolvability check (`resolveRef` or equivalent) and its mapping to `recorded-commit-unavailable` before restore.
