# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-478
Date: 2026-12-12
Pause Required: no

Contract: `chg-GH-478-contract.yaml` revision 3, shape `phased`, flags
`thin-coverage` + `irreversible`, 4 phases. Bundle
`sha256:4fe792ae5e61f7d9a0d7ae44598247b4b233ee73c1386b988f63bea9da69e23f`.
Source ticket: GH-478 (GitHub). Base `main-tools` tip 5ef1c1c66,
branch `feat/GH-478/hidden-command-targets-family-help`.

## Reproduction (before judging)

Run against the current tree with `TMPDIR=$PWD/tmp/tmpdir` and
`GITHUB_TOKEN="$(gh auth token)"`:

- `jaiship brief --help` — usage carries only `<binary> brief` and
  `<binary> brief --json`; no `change` target. Reproduced absent.
- `jaiship step --help` — usage lists `done` and `reopen` only; options omit
  `--phase` and `--handover`. The handler still dispatches `handover`
  (`packages/cli/src/commands/step.ts#VERBS`). Reproduced absent.
- `jaiship lint --help` — usage lists `lint <ref> [--registry]` and
  `lint plan <ref>`; options list only `--registry`; no `change`/`--open-items`/
  `--pm-notes`. Reproduced absent.
- `jaiship spend --help` — usage is the family form only; no `change` target.
  Reproduced absent.
- `jaiship state --help` — usage **already** carries
  `jaiship state migrate <ref> [--dry-run]`; options carry only `--foreground`
  and `--file`, omitting `--dry-run` and `--from-file`. The ticket's "hidden"
  state target is therefore hidden at the option/envelope level, not at usage.
- `packages/cli/src/help.ts` — `allHelpEntries()` returns the static table
  (`ROOT_HELP` + `COMMAND_HELP`); a `["brief","change"]` sub-entry already
  carries `<binary> brief change <ref>` and two examples.
- `scripts/checks/help-guide-coverage.ts` — iterates `PROMPT_REQUIRED_COMMANDS`,
  reads one page via `pageFor(command)` (M1 for brief/lint/spend, M6 for
  step/state), and carries no subcommand/target inventory. `allHelpEntries` is
  exported and could be imported as well. Confirmed.
- `tests/fixtures/help-guide/coverage.json` — `schemaVersion: help.coverage.v1`
  with `referencePages` and `commands` only; no `targets` member. Confirmed.
- Handler envelopes confirmed against the pages: `brief change`
  (`schemaVersion, changeRef, title, revision, state, openItems, flags,
  decisions, handover, missing, readTelemetry`), `step handover`
  (`arm: step-handover, changeRef, phase, draft, bytes, overBound,
  nextCommand`), `state migrate` (`arm: change, verb: migrate, dryRun, mapping`
  + landed report), `lint --open-items` (`target: open-items, changeRef,
  verdict: absent|valid, file`; refusals `change.schema.invalid`,
  `change.canonical.diverges`), `spend change` (`--by role|phase|gate`,
  `delivery.spend.change.v1`).
- `CONTRACT_OWNER_FLAGS = ["security","data","irreversible","protected-path"]`
  (`packages/core/src/contracts/contract.ts`). `thin-coverage` is a PM flag;
  `irreversible` is owner-only. The change touches `packages/cli/src/help.ts`
  (`thin-coverage`) and `.changeset/**` (`irreversible`) and no other mapped
  surface, so no unflagged-surface failure is due. The owner gate is the only
  outstanding owner signature — confirmed and consistent with the published
  open item and `pm-notes`.
- `.changeset/config.json` declares a `fixed` group of all five packages and
  every delivered changeset lists all five at minor.
- `jaiship plan validate GH-478` — `verdict=valid`, `tier=full`,
  `readyForDevelopment=true`.
- `jaiship review rounds allowed GH-478 --reader pre-code-reader --round 1` —
  `allowed=yes`, ceiling 3.

Not checkable read-only: GitHub tracker read via MCP was not exercised in this
pass; the ticket text supplied by the invoking session was taken as the source
ticket. No facet depends on an unread tracker fact.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [major] test_traceability — `chg-GH-478-contract.yaml` AC-01 / PROOF-01 / TC-01
   Gap: AC-01 requires each target phrase "together with the flags the target
   requires" (step `--phase`/`--handover`; lint `--pm-notes`/`--open-items`;
   spend `--ref`/`--phase`/`--by`; state `--dry-run`/`--from-file`). PROOF-01's
   predicate and TC-01 only assert that the joined usage/options/examples carry
   the *phrase*; they do not assert the flags. The `state` phrase
   `state migrate` is already present in base help and page, so the fixture's
   state row gates nothing on the help side and the check could stay green with
   the state options undocumented. This is recorded as RFIND-01 (material).
   Suggested remediation target: contract
   Suggested fix: add a proof obligation + test that asserts the required
   options per family (test file already in PH-03 scope), or narrow AC-01's
   flag clause to what the phrase check proves.

2. [minor] test_traceability — `tests/checks/help-guide-coverage-mutants.test.ts`
   (RFIND-02)
   Gap: AC-06's page-side mutation and the targets page read run against temp
   roots. Existing suites that call `runHelpGuideCoverage(root)` build roots
   from M1/M2/M4 only (`install-conformance-mutants`, `provider-coverage-mount`,
   `projects-help`, `steer-mutants`); none copy the M6 root. A targets loop that
   reads `pageFor("step"|"state")` without a try/catch throws on those roots, and
   an AC-06 mutation on an M6 page reports "missing reference page" (no phrase).
   Suggested remediation target: contract/plan
   Suggested fix: state that the targets page read reuses the existing
   try/catch "missing reference page" failure, and that the AC-06 temporary root
   copies the M6 root or mutates an M1 target.

3. [minor] plan_doc_update_coverage — `doc/spec/features/feature-agents-and-commands.md`
   (RFIND-03)
   Gap: PH-04 updates the check row (line 171) and CI row (line 239) but the
   component row (line 212) and fixture row (line 214) still describe only a
   command/reference-page inventory, and the check row's page-root list omits
   the M6 root. The spec would be internally narrower than the delivered check.
   Suggested remediation target: contract/plan
   Suggested fix: reconcile rows 212/214 (and the M6 omission) in PH-04, or
   record why the remaining drift is accepted.

4. [minor] cross_artifact_consistency — `.changeset/config.json` / AC-08 (RFIND-04)
   Gap: AC-08/PROOF-08 require naming `@delivery-os/cli` at minor, but the repo
   uses a `fixed` five-package group and every delivered changeset lists all five
   at minor. A literal single-package note would diverge from convention.
   Suggested remediation target: contract
   Suggested fix: state the lockstep package set the changeset must carry.

5. [minor] test_traceability — `scripts/checks/help-guide-coverage.ts` (RFIND-05)
   Gap: The check must resolve the exact family entry (`path.length === 1`). If
   it joins every entry whose `path[0]` is the family, the pre-existing
   `[brief, change]` sub-entry already satisfies `brief change` on the base tree,
   defeating the help-side gate and the AC-05 removal mutation.
   Suggested remediation target: contract/plan
   Suggested fix: state exact-entry selection in DEC-03/PH-03-S01.

## Gate result

NOT_READY. Material finding RFIND-01 fails `test_traceability`; the verdict is
`fail`. No pause is required: the only human input (the `irreversible` owner
gate) is already published as open item 1 and does not block delivery start.
The Definition of Ready remains a hard gate; delivery may not start until the
contract/proof gap is closed.
