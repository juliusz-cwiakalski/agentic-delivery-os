# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-705
Date: 2026-12-29
Pause Required: no

## Reproduction (on base tip 329383c5f / revision 1)

- Read `packages/core/src/domain/obligation-mutate.ts` lines 205-251: `resolveMutationObligation` reads `slot = obligation.command` and refuses `slot === undefined` at lines 223-228 with `change.ref.unresolved` detail `the obligation <id> cites no command; a mutation needs one to run` (grep finds that literal only at line 226).
- Read `packages/core/src/domain/obligation-run.ts` lines 125-189: `resolveObligationTestPath` resolves a declared `proofs.tests` entry by id/path or a path-like reference; `resolveObligationRunCommand` builds `{ argv: ["bun", "test", testFile], cwd: ".", origin: "tool" }` for a method test obligation with no explicit command.
- Read GH-420 contract `doc/changes/2026-12/2026-12-29--GH-420--provider-choice-follows-quota/chg-GH-420-contract.yaml`: PROOF-08, PROOF-01 and PROOF-14 are `method: test` obligations citing TC-08/TC-01/TC-14 with no `command` slot, confirming the ticket's reported proof shape.
- Ran `bun test tests/behaviour/obligation-mutate.test.ts tests/behaviour/obligation-mutate-removal.test.ts tests/behaviour/obligation-run-legs.test.ts`: 15 pass, 0 fail, 596 expect() calls in 416.00ms.
- Ran `bun test tests/checks/privacy-release.test.ts`: 7 pass, 0 fail, 12 expect() calls in 9.34s.
- Ran `jaiship plan validate GH-705` (valid, tier=full, readyForDevelopment=true), `jaiship lint change GH-705` (pass), `jaiship preflight GH-705` (pass, checks=8 misses=0), `jaiship workflow status GH-705` (pre_code_read, shape flagged, flags contract, thin-coverage, irreversible), `jaiship blockers list GH-705 --json` (question #1 `owner gate: irreversible requires sign-off`, owner=owner).
- Not reproduced: a live `obligation mutate` invocation against GH-420 (read-only gate; behavior established from source and the GH-420 contract proofs).
- Verified supporting facts: `schemas/contract.schema.json` obligation `allOf` requires `test` for method test and `command` for method command; `tests/structure/store-test-classification.test.ts` pins scanned=2004 and baseScanned=2002; `tests/structure/content-inventory.test.ts` already pins `resolveMutationObligation` and `resolveObligationRunCommand`; `.changeset/config.json` fixed group is the five packages; `tests/behaviour/obligation-mutate*.test.ts` fixtures currently use only `method: command` with `command: {cite: gate}`.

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
1. [material|major] cross_artifact_consistency — chg-GH-705-contract.yaml#L73 (DEC-04)
   Gap: DEC-04's choice states "The contract leaves flags.active empty and records the classify proposals from VFACT-08 in notes" and its consequences state "flags.active remains empty in this revision until PM/owner classification", while the contract's flags section at L152 sets `active: ["contract", "thin-coverage", "irreversible"]`, events.jsonl sequences 5-6 record the confirmed classifications, and pm-notes records the same. The accepted decision record contradicts the contract's own flag state, which determines the change shape and whether the pre-code read runs.
   Suggested remediation target: contract
   Suggested fix: revise DEC-04 through `contract revise` so its choice and consequences record the actual classified state (active flags contract, thin-coverage, irreversible confirmed in revision 1; unconfirmed history proposals left unconfirmed; pending owner sign-off gate as an open item).
2. [useful|minor] ac_quality — chg-GH-705-contract.yaml#L40-41 (AC-01, AC-02, PROOF-01)
   Gap: AC-01/PROOF-01 and AC-02 narrow command-less method test resolution to a declared `proofs.tests` entry by id or path, while `resolveObligationTestPath` also accepts a path-like test reference containing `/` or `.test.` and scope.in API-01 and the root-cause note name that form. The criteria/predicate should match the full run-accepted shape or explicitly exclude the non-declared path-like form.
   Suggested remediation target: contract
   Suggested fix: align AC-01, AC-02 and PROOF-01 wording with `resolveObligationTestPath` (cover the path-like reference in the parity case or state it out of scope).
3. [useful|minor] process — chg-GH-705-open-items.yaml#L11 (owner gate question #1)
   Gap: question #1 "owner gate: irreversible requires sign-off" (owner=owner) remains unanswered in open items while pm-notes says the owner confirmed irreversible; the `irreversible` sign-off add-on is met only by a `blockers answer <ref> <item> --flag irreversible` revision-less signature and is due at `pr` (ownerGatesCleared), not at the pre-code read.
   Suggested remediation target: pm
   Suggested fix: clarify pm-notes wording (flag confirmation vs sign-off) and have the owner sign question #1 with `--flag irreversible` before dod/pr.

## Notes
- RFIND-01 earns the `contract` escalation (`contract classify GH-705 --confirm contract --role pm`) as reported by `jaiship review finding list GH-705 --json`; the contract already carries the `contract` active flag.
- RFIND-02 and RFIND-03 are non-material and fail no facet; they remain open for contract-author/pm settlement.
