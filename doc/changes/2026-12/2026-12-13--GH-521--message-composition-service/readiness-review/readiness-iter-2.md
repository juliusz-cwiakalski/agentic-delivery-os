# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-521
Date: 2026-12-14
Pause Required: no

Targeted re-read of the delta only (contract revision 2 -> revision 14, absorbing RFIND-01..08),
per `<review_scope>`: the facets the delta touches were re-read; facets the delta does not touch
reuse iteration 1's evidence at the same source revision.

## Evidence base

- Round earned and allowed: `jaiship review rounds allowed GH-521 --reader pre-code-reader --round 2`
  -> `allowed=yes material_findings=4 large=yes ceiling=3 escalation=yes`, "round 2 is earned by a
  material finding".
- Bundle: `jaiship context bundle GH-521 --for pre-code-reader --ref GH-521`, revision 14,
  `sha256:d951c83d875298e8b341d44846938a4a7135de4652ccf4e5aafecfeb2078418a`, shape=phased,
  flags=contract, thin-coverage, first-of-a-kind, data, irreversible, protected-path. The bundle
  again reports `ticket` missing (tracker read not supplied); the ticket was read from the design
  of record at `tmp/gh-521-ticket.md` (sections 5.7, 5.8, 5.9, 5.10, 5.14, 6).
- Sections read through `context get --section <id>` at revision 14: goal, facts, criteria,
  decisions, proofs, work, flags.
- Prior record: `readiness-review/readiness-iter-1.md`; open findings `review finding list GH-521`
  (RFIND-01..08, all open at round-2 start).
- Verified at the base tree: `jaiship plan validate GH-521` (verdict=invalid, see RFIND-09);
  `jaiship lint GH-521` (conforms, pm-notes target); `schemas/contract.schema.json`
  `$defs/deliveryRequest/properties/description/maxLength = 16384` and
  `$defs/squash/properties/commitMessage/maxLength = 16384`; `bun test tests/golden` (377 pass,
  0 fail, 69 files) so `cmd-golden` is a runnable preflight vector; `tests/acceptance`,
  `tests/golden`, `doc/planning/oss-tooling/milestones/m1/man-page.md`,
  `.opencode/agents/contract-author.md`, `.ados-claude/agents/contract-author.md`,
  `tests/structure/commit-contract.test.ts`, `tests/checks/contract-bounds.test.ts` all exist;
  `package.json:14` `test` = `bun run scripts/gate/battery-durations.ts run` (one `bun test`
  spawn over the tree), and `ts-test` is the CI job that runs `pnpm test`
  (`tests/checks/id-prefix-register-binding.test.ts:90`, `tests/checks/parity-gate-wiring.test.ts:206`);
  `.jaiship/config.yaml` `commandPolicy.allow` admits exactly `bun test`, `bun run scripts/checks`,
  `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `git diff`.
- Read, not run: the projection source `packages/core/src/domain/contract-scope.ts:152-176`, which
  establishes RFIND-09/10 by construction.

## Finding resolution (round 1 -> revision 14)

- RFIND-01 (material, plan_coverage): RESOLVED. PH-00 exists with `executor: acceptance-author`,
  `dependsOn: []`, paths `tests/acceptance/message-telemetry.acceptance.test.ts` (TC-25) and
  `tests/behaviour/commit-message-characterization.test.ts` (TC-26); PH-01 `dependsOn: [PH-00]`,
  and PH-03 reaches PH-00 transitively through PH-01, so the characterization step (PH-00-S02)
  precedes PH-03-S01's sanitizer removal. DEC-10 records the choice; PROOF-06 and PROOF-12 cite
  TC-26 and TC-25.
- RFIND-02 (material, cross_artifact_consistency): RESOLVED. AC-15 and AC-16 name
  contract-author among the batch-verb defaults and both trees; PROOF-15/PROOF-16 carry it in
  observable and predicate; TC-23 lists reviewer, readiness-reviewer, contract-author and pm;
  PH-06-S02 paths carry `.opencode/agents/contract-author.md` and
  `.ados-claude/agents/contract-author.md`.
- RFIND-03 (material, cross_artifact_consistency): RESOLVED. Every TC path is executed by a phase
  verify: TC-11/12/13/14 by `cmd-sanitizer`/`cmd-phase`/`cmd-commit`, TC-15..19 by
  `cmd-structure-suite` (`bun test tests/structure`), TC-18/19 also by `cmd-structure`, TC-20 by
  `cmd-golden` (`bun test tests/golden`), TC-21/27 by `cmd-delivery`, TC-22 by `cmd-help`, TC-23 by
  `cmd-prompt`, TC-25 by `cmd-acceptance`, and the behaviour suites TC-01..10, TC-24, TC-26 by the
  `ts-test` gate declared on PH-02 and PH-06. Every cmd argv is inside the allowlist. Residual,
  non-material: the behaviour suites are observed only at the merge gate, which DEC-07 defends and
  the author documents; the root cause of RFIND-03 (an unobserved deliverable) is closed.
- RFIND-04 (material, cross_artifact_consistency): RESOLVED. AC-06 states "every tracker reference
  other than the change ref is refused, a same-project reference such as `GH-999` included" with a
  GH-999 vector; AC-13 carries the same vector ("refused by the single-change-ref rule");
  PROOF-06's establishes, observable and predicate name the same-project refusal; TC-11's case
  says it; RSK-02's mitigation now reads "every tracker reference other than the change ref".
- RFIND-05 (useful): RESOLVED. AC-20 adds the 16,385-character `deliveryRequest.description`
  vector refused at contract write, plus the 16,000 in-bound vector; PROOF-20 and TC-27 carry it;
  the 16,384 bound is the real schema bound.
- RFIND-06 (useful): RESOLVED. TC-18 now reads "the commit contract carries the additive message
  member and declares no subject-or-body string seam" at `tests/structure/commit-contract.test.ts`,
  which is in PH-04 and PH-04-S02 paths; PROOF-09 names it for the seam member.
- RFIND-07 (useful): RESOLVED. API-3 pins each message verb's positional and flags; API-8 pins
  `review finding add-batch <ref> --round --reader --from-file` and
  `contract add-batch <ref> --role --from-file`; PH-02-S04 defers to API-3 and PH-04-S03 names the
  API-8 grammar verbatim.
- RFIND-08 (useful): RESOLVED. `doc/planning/oss-tooling/milestones/m1/man-page.md` is in
  goal.docs, AC-15, PROOF-15 (observable and predicate) and PH-06-S01 paths, and the file exists.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL (RFIND-09)
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings (round 2)

1. [material|major] plan_coverage / contract - contract `work` phases PH-00..PH-06
   Gap: the plan source does not validate. `jaiship plan validate GH-521` ->
   `verdict=invalid artifact=yaml:chg-GH-521-contract.yaml tier=full readyForDevelopment=false
   error=plan.schema.invalid field=id phase=1`, machine detail `duplicate phase id`; the per-phase
   projection is `1,1,2,3,4,5,6` (PH-00 and PH-01 both ordinal 1). Cause read in
   `packages/core/src/domain/contract-scope.ts:152-157,175`: `phaseOrdinalOf` parses `PH-00` to 0,
   rejects `parsed > 0`, and falls back to `index + 1 = 1`, colliding with PH-01's own 1. No other
   change contract in `doc/changes/**` uses `PH-00`, so this change is the first to project an
   invalid plan, and it is the plan artifact every later phase and `@coder` read.
   Suggested remediation target: contract
   Suggested fix: renumber the phases so each ordinal is >= 1 and unique (the acceptance phase
   becomes PH-01 and the rest shift to PH-07, with their steps), and confirm
   `jaiship plan validate GH-521` reads valid before re-reading.
   Turned into RFIND-09.

2. [useful|minor] process - `packages/core/src/domain/contract-scope.ts:152-157`
   Gap: `phaseOrdinalOf` silently maps a zero-ordinal phase id to the phase's 1-based position
   instead of refusing or honouring 0, so any contract whose first phase is `PH-00` projects a
   duplicate id. This file is outside the change's declared scope.
   Suggested remediation target: contract
   Suggested fix: file a ticket for the projection (honour 0 or refuse a zero ordinal at contract
   write) and do not have this change depend on the defect. Recorded once as RFIND-10.

3. [useful|minor] decision_capture - contract DEC-07 `why` and `consequences`
   Gap: DEC-07 states the behaviour-directory run "lints this change folder's pm-notes, which is
   the PM's artifact and carries no phases block" and that "the missing pm-notes phases block is
   reported to the PM". At revision 14 the pm-notes carries the phases block and
   `jaiship lint GH-521` reads `conforms`; the sentence and its consequence are stale while the
   exclusion still rests on them.
   Suggested remediation target: contract
   Suggested fix: restate the why on the repeatability ground alone, or re-test the behaviour
   directory now that the block exists. Recorded as RFIND-11 (non-material: coverage is held by the
   ts-test gate either way).

## Regression check on the delta

- AC-01..AC-20 each carry one obligation (PROOF-01..20) and each appears in at least one phase's
  criteria list; AC-19 and AC-20 remain covered. No criterion lost its proof and no proof lost its
  test.
- Flags unchanged and still discharged: `data` and `thin-coverage` by PH-00 (DEC-10), `contract`,
  `first-of-a-kind`, `irreversible`, `protected-path` by the process gates; no surface-map,
  authority, merge-policy or decision-policy path entered the plan.
- Command allowlist unchanged: every cmd argv is `pnpm typecheck`, `bun test <paths>` or
  `pnpm check:boundaries`; `ts-test` is a declared gate, not an argv; no verify cites a file the
  change creates.

## Verdict rationale

RFIND-01..08 are all addressed by revision 14 without regression. One new material finding blocks:
the change's plan source projects two phases to the same id, so `plan validate` returns invalid
with `readyForDevelopment=false` (RFIND-09) and `plan_coverage` fails. Two useful findings are
recorded (RFIND-10, the out-of-scope projection defect; RFIND-11, the stale DEC-07 sentence) and
fail no facet. No human-input decision is pending (OQ-01/OQ-02 carry defaults), so no pause flag.

Next: `@pm` reopens `contract` with `jaiship workflow reopen GH-521 contract --reason RFIND-09`;
a round 3 is allowed only if round 2 carries this material finding (`rounds allowed` ceiling 3,
escalation yes).
