# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-686
Date: 2026-12-26
Pause Required: no

## Facet Summary
- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Verification performed (reproduce before judging)
- Source ticket loaded with `GITHUB_TOKEN="$(gh auth token)" gh issue view 686 --repo juliusz-cwiakalski/agentic-delivery-os --json ...`: OPEN, milestone "M6: Efficient change delivery", labels change/priority:high/spec-ready; ACs require parallel fresh dispatch admission, `dispatch wave` admission/typed per-ref refusal only for real conflicts, genuine unreadable fail-closed, and unit/behaviour coverage.
- Bundle read: `jaiship context bundle GH-686 --for pre-code-reader --ref GH-686` (shape=phased, flags=contract,thin-coverage,irreversible, revision=4); sections goal/facts/criteria/decisions/proofs/work/flags fetched through `jaiship context get` (ticket section not served; ticket read from GitHub).
- `jaiship workflow status GH-686`: state pre_code_read, shape phased, flags contract, thin-coverage, irreversible. `jaiship plan validate GH-686`: valid, artifact yaml:chg-GH-686-contract.yaml, tier full. `jaiship lint change GH-686`: exit 0. `jaiship preflight GH-686 --json --no-service`: verdict pass (citations/commands/literals/gates/obligations/impact pass; typed-block skipped because tracker not supplied).
- Source reproduction: `packages/core/src/app/dispatch.ts` lines 1380-1490 and 2020-2050 confirm lease-first order, `dispatch.lane-worktree` appended after successful provisioning before spawn, and active `dispatch.lane` appended at session acquisition; `dispatch.lane` carries `worktreePath` only when a worktree was provisioned. `packages/cli/src/edge.ts` readLiveDeclaredScope returns unreadable when lane is undefined; `packages/cli/src/production.ts` laneDeclaredScope/resolveLiveDeclaredScopes read only `dispatch.lane` records before this change; `packages/core/src/app/queue.ts` declaredScopeVerdict immediately refuses `scope:unreadable; ref:<ref>` for unreadable entries and only re-resolves missing refs.
- Base suites run: `bun test tests/behaviour/dispatch-lane-overlap-admission.test.ts -t "a live lane with no lane record yet"` -> 1 pass (confirms the provisioning lease is refused unreadable on base); `bun test tests/behaviour/dispatch-wave-prep.test.ts tests/behaviour/lane-admission-spec-current-truth.test.ts` -> 18 pass 0 fail; `bun test tests/behaviour/dispatch-lane-overlap-admission.test.ts tests/behaviour/dispatch-production-worktree.test.ts --timeout 120000` -> 103 pass 0 fail.
- Prior readiness records: none (first round). `jaiship review finding list GH-686` before recording: 0 findings. `jaiship review rounds allowed GH-686 --reader pre-code-reader --round 1`: allowed=yes.

## Findings
1. [material|major] cross_artifact_consistency — doc/changes/2026-12/2026-12-26--GH-686--concurrent-fresh-dispatch-admission/chg-GH-686-contract.yaml#notes:361 (RFIND-01)
   Gap: The coder-facing note `provisioning-window-contract` defines a provisioning lane as a live lease whose ref has "no durable `dispatch.lane` record carrying a `worktreePath` and no durable `dispatch.lane-worktree` record carrying a `worktreePath` yet". An in-checkout lane has a durable `dispatch.lane` record with no `worktreePath` (dispatch.ts writes it only for provisioned worktrees), which the note classifies provisioning pending, while AC-04, API-2, DEC-01 and PH-01-S02 require an in-checkout record without a worktree path to read the invoking checkout. PH-01-S03/DEC-01/AC-04 also phrase resolution as "newest `dispatch.lane` record carrying a `worktreePath`", which skips a newer pathless record. Evidence: contract lines 42, 52, 88, 102-105, 361; production.ts lines 12653-12760; edge.ts lines 1211-1238; dispatch.ts lines 2020-2050.
   Suggested remediation target: contract
   Suggested fix: Define provisioning as no durable `dispatch.lane` record for the ref and no `dispatch.lane-worktree` record (not "carrying a worktreePath"), keep an existing pathless `dispatch.lane` record resolving the invoking checkout, and state the precedence when a pathless lane record coexists with a lane-worktree record consistently across the note, DEC-01, AC-04, API-2 and PH-01-S02/S03.

2. [material|major] decision_capture — doc/changes/2026-12/2026-12-26--GH-686--concurrent-fresh-dispatch-admission/chg-GH-686-contract.yaml#PH-03 (RFIND-02)
   Gap: PH-03's executor is `doc-syncer` and PH-03-S02 instructs that executor to amend the governing Proposed decision records TDR-0078 and TDR-0080. TDR-0080's own amendment clauses (lines 135, 244, 269, 376) state a governing-decision change is a decision act authored by `@decision-advisor` at PH-03-S02 from the contract as durable source, not a documentation edit; AGENTS.md assigns decision-record authoring to `@decision-advisor`, and GH-585's PH-03-S02 explicitly ran the TDR-0080 re-authoring through `@decision-advisor` (GH-611's doc phase even said report a finding for decision-advisor rather than edit the record).
   Suggested remediation target: contract
   Suggested fix: Assign the TDR-0078/TDR-0080 in-place GH-686 amendment to `@decision-advisor` as a decision act (PM coordinates) sourced from DEC-01..DEC-03/AC-01..AC-06, with PH-03-S02 keeping only the spec/guide/reference-page/doc-conformance/pin reconciliation.

3. [material|major] system_spec_consistency / plan_doc_update_coverage / cross_artifact_consistency — doc/spec/features/feature-state-layer.md#L175 (RFIND-03)
   Gap: The doc plan (goal.docs and PH-03 paths) omits `doc/spec/features/feature-state-layer.md` and instructs preserving prior required phrases while removing stale no-lane-record claims. But the GH-585 doc-conformance rows pin "leave/… stay unchanged: fresh-dispatch fail-closed admission, readable no-lane resolution and the park unchanged" on feature-state-layer.md and six other pages (tests/checks/doc-conformance.test.ts lines 10345, 10357, 10389, 10404, 10417, 10430, 10459) and TDR-0080 B-5 "The rule leaves fresh-dispatch fail-closed admission and the park unchanged, byte for byte" (TDR-0080 line 258). GH-686 changes fresh-dispatch admission for provisioning lanes, so these pinned phrases become false in current-truth docs; preserving them contradicts AC-06's no-stale-claim requirement, while qualifying them breaks the undeclared GH-585 pins.
   Suggested remediation target: contract
   Suggested fix: Add `doc/spec/features/feature-state-layer.md` to goal.docs and PH-03 paths, and explicitly plan the qualification of the prior fresh-dispatch-unchanged pinned clauses (e.g. scoped to the recorded-lane resume rule, with the GH-686 provisioning arm named) including the matching doc-conformance GH-585 row and TDR-0080 B-5 updates.

4. [material|major] spec_completeness — doc/changes/2026-12/2026-12-26--GH-686--concurrent-fresh-dispatch-admission/chg-GH-686-contract.yaml#AC-03 (RFIND-04)
   Gap: Ticket AC-01 requires a fresh dispatch started while another fresh lane is still provisioning to be admitted or wait boundedly instead of refusing `scope:unreadable`. A fresh dispatch of a previously recorded ref whose worktree is missing is a documented flow (feature-dispatch-engine.md line 233: "a fresh dispatch re-creates the worktree at the recorded path"); the lease is claimed before provisioning, and the recorded `dispatch.lane`/`dispatch.lane-worktree` record exists with its worktree absent until provisioning completes. AC-03 vector 1, DEC-01, API-1 and PH-01-S01 require any present record whose recorded worktree is absent to refuse immediately `scope:unreadable; ref:<ref>`, so a sibling fresh dispatch still fails closed during that provisioning window and ticket AC-01 is unmet for it.
   Suggested remediation target: contract
   Suggested fix: Either handle a newly claimed live lease whose recorded worktree is absent while provisioning runs as retryable provisioning pending (with the session-less/absence distinction stated), or explicitly scope AC-01/NG to first-dispatch refs with no durable record and record the re-provisioning residual rather than claiming ticket AC-01 generally.

5. [useful|minor] contract — chg-GH-686-contract.yaml#AC-03/DEC-01/API-1/note (RFIND-05)
   Gap: Refusal detail at the wait bound leaves two alternatives (`scope:unresolved; ref:<ref>; cause:retry-exhausted` or `scope:unreadable; ref:<ref>`) in AC-03 vector 3, DEC-01, API-1, PROOF-04 and the coder note, so tests and the operator detail contract cannot pin one exact token.
   Suggested remediation target: contract
   Suggested fix: Pin one token (or state the exact condition selecting each token) and align AC-03/PROOF-04/API-1/note.

6. [useful|minor] design — chg-GH-686-contract.yaml#OQ-01 (RFIND-06)
   Gap: OQ-01 keeps the 90 000 ms `queue.lease-ttl` wait while `lane.provisioning-bound` allows ~240 s worst-case provisioning (VFACT-08); a provisioning lease can go stale mid-window, and AC-03 vector 4/RSK-01 treat a stale lease no longer blocking as expected without covering pre-session same-ref takeover or overlap admission while the first provisioner is still running.
   Suggested remediation target: contract
   Suggested fix: Record the stale-mid-provisioning consequence explicitly (accepted risk or a recorded decision) and confirm the same-ref single-flight/stale-takeover behavior is acceptable during the provisioning window.

## Notes
- Reproduction established the reported base behavior: a live lease with no lane record is treated unreadable and refuses fresh claims, and dispatch ordering places the lease before lane/lane-worktree records. The findings above are contract/plan defects found against the ticket and system docs; no source code was modified.
- Material findings RFIND-01 to RFIND-04 require contract remediation before delivery; RFIND-05 and RFIND-06 are non-material.
