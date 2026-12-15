# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-521
Date: 2026-12-14
Pause Required: no

## Evidence base

- Bundle: `jaiship context bundle GH-521 --for pre-code-reader --ref GH-521`, revision 2, `sha256:8737c2122f24b8ebf6bd294a763772f230b28ba5f395219fd81ffc1de0513179`. The bundle reports `ticket` missing (tracker read not supplied); the ticket was read in full from the design of record at `tmp/gh-521-ticket.md` (issue body, worked examples, owner decisions).
- Reproduction (allowlisted read-only commands, base tree, clean `git diff`):
  - `bun test tests/behaviour/commit-message.test.ts tests/behaviour/commit-subject-derived.test.ts` -> 14 pass, 0 fail.
  - `bun test tests/structure/commit-contract.test.ts tests/structure/content-inventory.test.ts` -> 19 pass, 0 fail.
  - `packages/core/src/domain/commit-message.ts:23,29,32` confirms `stripInventedRefs` compiles the uppercase-prefix regex, strips every non-change match and collapses `\s{2,}`; every ticket output in section 1 reproduces by construction (`Step: -S04\nPhase: Role: doc-syncer`, `Finding: Category: code\nRaised by: reviewer`, `Refs: ,`).
  - `packages/core/src/domain/phase-commit-message.ts` emits `<type>(<ref>): <lowerFirst(title)>` with no truncation; GH-487 PH-01 title (87 chars) and GH-497 PH-01 title (59 chars) exist at the base in their change contracts, giving 102 and 74 character subjects with the 15-character header.
  - `.jaiship/config.yaml:173-180` admits exactly `bun test`, `bun run scripts/checks`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `git diff`; every contract command is within it.
  - `packages/core/src/state/**` is in the surface map `data` set and `.opencode/agents/**` is protected; the active flags follow.
- Not reproduced: the ticket's installed-build `jaiship commit GH-487 --from-phase PH-01 --dry-run` and `GH-497` lines, because those lanes' state roots are not resident here; the lengths were established from the stored titles and the header instead. `jaiship message lint` does not exist on the base (expected: it is this change's deliverable).

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material|major] plan_coverage / coverage - contract `work` + `flags`
   Gap: `data` is active (`packages/core/src/state/commit-telemetry.ts`), and `thin-coverage` is active. `.opencode/agents/pm.md:355,415` and `packages/core/src/domain/change-brief.ts` (`CHANGE_BRIEF_FLAG_ADD_ONS.data`, "acceptance tests written first", due delivery) require `@acceptance-author` to write acceptance criteria and tests before the coder. The contract contains no `acceptance-author` phase/executor and no acceptance test path (`grep -i acceptance` over the contract returns nothing), and PH-03-S01 changes the sanitizer and its existing tests in one step, so thin-coverage's "characterization tests first" is unscheduled.
   Suggested remediation target: contract
   Suggested fix: add an `executor: acceptance-author` phase/step at the head of PH-01 (criteria + acceptance tests at the change boundary) and a characterization step before PH-03-S01; or record the flag's removal/justification through classification.

2. [material|major] cross_artifact_consistency / contract - contract `criteria` AC-16, `proofs` PROOF-16, `work` PH-06
   Gap: ticket section 5.14 and AC16 name `reviewer, readiness-reviewer, contract-author, pm` as the definitions that name the batch verbs as the default. PH-06-S02 and its paths modify `coder, reviewer, readiness-reviewer, pm, pr-manager`; `.opencode/agents/contract-author.md` is in no phase path. TC-23's case lists `coder`, not `contract-author`. The ticket requirement is not delivered.
   Suggested remediation target: contract
   Suggested fix: name `contract-author` (source and generated `.ados-claude` copy) in AC-16/PROOF-16/TC-23 and PH-06-S02 paths; keep `coder` only for the `message pr` consumer rule.

3. [material|major] cross_artifact_consistency / coverage - contract `work.commands` and phase verify
   Gap: 15 of 24 proof tests are in no verify argv: TC-01..TC-10, TC-15..TC-17, TC-20, TC-24 (all `message-*` behaviour/structure and the golden suite). `cmd-golden` runs `tests/golden/commit-envelope.test.ts`, not `tests/golden/message-examples.test.ts`. PH-02 and PH-06 verify drop the ticket's own `bun test tests/behaviour/message-*.test.ts`, `pnpm check` and `jaiship message lint` (ticket lines 520, 524). DEC-07 explains why a created file cannot be cited, but not why the allowlisted `pnpm check`/`pnpm test` (runnable on the base) is absent, so a phase can pass its verify with its deliverable unobserved.
   Suggested remediation target: contract
   Suggested fix: add `pnpm check` (or `pnpm test`, or directory arguments such as `bun test tests/behaviour tests/structure tests/golden`) to PH-02 and PH-06 verify, and point `cmd-golden` at the message golden suite.

4. [material|major] cross_artifact_consistency / contract - contract `criteria` AC-06, `proofs` PROOF-06
   Gap: ticket section 5.7 states "a message that names a tracker ref other than the change ref is refused". AC-06, PROOF-06 and PH-03-S01 only refuse a reference outside the declared grammar, so a same-project reference such as `GH-999` is admitted although it is not the change ref. The removed sanitizer refused every non-change tracker reference; RSK-02's mitigation is therefore narrowed.
   Suggested remediation target: contract
   Suggested fix: state the "only the change ref" rule in AC-06/AC-13 and add a vector for a same-project foreign tracker ref.

5. [useful|minor] contract - contract AC-20 / proofs PROOF-20 / TC-08
   Gap: AC-20 names `deliveryRequest.description`, but all three vectors and TC-08 cover only `squash.commitMessage`; no case renders an over-bound PR description.
   Suggested remediation target: contract
   Suggested fix: add a PR-description vector to PROOF-20/TC-09, or state that the schema bound (16,384) is the only PR bound.

6. [useful|minor] contract - contract TC-18
   Gap: TC-18's path `tests/structure/commit-contract.test.ts` is in no phase path and the file tests commit contracts data-only, not the typed-write seam. The seam clause is proven by TC-14 (`tests/behaviour/commit-command.test.ts`).
   Suggested remediation target: contract
   Suggested fix: move TC-18 to the file that asserts the seam (or drop the duplicate) and list its path.

7. [useful|minor] contract - contract work verbs
   Gap: the exact flag grammar for `message render/show/lint/explain/pr/landing` (ticket 5.8) and `review finding add-batch` / `contract add-batch` (ticket 5.14) is not pinned in any criterion or step.
   Suggested remediation target: contract
   Suggested fix: pin the required and optional flags per verb in the interface or step.

8. [useful|minor] coverage - contract `goal.docs` and PH-06 paths
   Gap: ticket 5.8 requires the family in the man page; neither `goal.docs` nor PH-06 lists `doc/planning/oss-tooling/milestones/m1/man-page.md`.
   Suggested remediation target: contract
   Suggested fix: add the man-page row to `goal.docs`/PH-06-S01, or record that help and the reference page subsume it.

## Verdict rationale

Four material findings: the `data`/`thin-coverage` pre-coder test obligation is missing from the plan (F1), the ticket's `contract-author` batch-verb requirement is replaced by `coder` (F2), the phase verify does not execute 15 of the 24 proof tests and drops the ticket's aggregate (F3), and the tracker-reference refusal is narrowed to a grammar check (F4). `spec_completeness`, `ac_quality`, `plan_coverage` and `cross_artifact_consistency` fail. No human-input decision is pending (OQ-01/OQ-02 carry defaults), so no pause flag.
