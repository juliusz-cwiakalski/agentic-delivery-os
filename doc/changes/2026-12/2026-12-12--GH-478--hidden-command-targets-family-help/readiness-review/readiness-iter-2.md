# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-478
Date: 2026-12-12
Pause Required: no

Contract: `chg-GH-478-contract.yaml` revision 10, shape `phased`, flags
`thin-coverage` + `irreversible`, 4 phases. Bundle
`sha256:9668d1b22feae4a6be52f7729c1c64f7f706d89c0ffa248ec1e0d7d308258576`,
`missing: none`. Re-reviewed delta is revision 3 -> 10 (`contract revise` chain);
base `main-tools` tip; branch `feat/GH-478/hidden-command-targets-family-help`.

## Reproduction (before judging)

The base help tables are unchanged from `main-tools` (`git diff main-tools...HEAD --
packages/cli/src/help.ts` empty). Worked from the exact family-entry join the
contract specifies (usage lines + option tokens/descriptions + examples) with
`bun tmp/tmpdir/probe.ts` importing `allHelpEntries` from
`packages/cli/src/help.ts`:

```
### brief: exactEntries=1
  "brief change" present=false
### step: exactEntries=1
  "step handover" present=false
  "--phase" present=false
  "--handover" present=false
### lint: exactEntries=1
  "lint change" present=false
  "lint <ref> --open-items" present=false
  "--open-items" present=false
  "--pm-notes" present=false
### spend: exactEntries=1
  "spend change" present=false
  "--by" present=false
### state: exactEntries=1
  "state migrate" present=true
  "--dry-run" present=true
  "--from-file" present=true
```

So brief/step/lint/spend are red on base as the contract claims, but the **state
row is green on base**: the exact `state` entry's usage lines already include
`<binary> state migrate <ref> [--dry-run]` and `<binary> state apply <ref>
--from-file <ops.yaml>` (help.ts:1427-1430). Confirmed on the base tree
(`git diff main-tools...HEAD -- packages/cli/src/help.ts` empty; worktree clean
for that file).

Read for RFIND-02..05: mutants `tempRoot` copies only M1/M2/M4 today
(`tests/checks/help-guide-coverage-mutants.test.ts:17-24`); spec rows 171 (check),
212 (component), 214 (fixture), 239 (CI); `.changeset/config.json` fixed group is
exactly @delivery-os/core, @delivery-os/adapters, @delivery-os/cli,
@delivery-os/mcp, @delivery-os/opencode.

## Delta audit (rev 3 -> rev 10)

Confined to the five findings: goal statement, scope.in, API-02/03, AC-01
statement+vectors, AC-07/08, DEC-03, PROOF-01/07/08, TC-01, PH-03
goal/S01/S02/S03/nextInputs, PH-04 goal/S01/S02, RSK-04, gate-mechanism note.
No unrelated substantive change. NG-01 and AC-02 still forbid any handler,
flag-parser, exit-code, envelope or error-identity change; PH-01 touches only
`packages/cli/src/help.ts`, so no behavioural change is implied. Confirmed.

## RFIND resolution

- RFIND-01: **not fully verified.** Each fixture row now declares `requires`
  (API-03, PH-03-S01); the check joins the exact single family entry
  (`path.length === 1`) and tests phrase + requires tokens (API-02, DEC-03,
  PH-03-S01, gate-mechanism note); AC-01 vectors, PROOF-01 and TC-01 state and
  test the tokens. But the specific premise "`state migrate` is red on base only
  because `--dry-run`/`--from-file` are absent" is **false**: both tokens are
  already in the state entry's usage, so the state row passes on base and the
  state option declarations remain ungated. See RFIND-06.
- RFIND-02: **verified.** PH-03-S03 builds the temp root from M1/M2/M4 **and M6**
  plus the fixture and asserts a page-side mutation names family + phrase.
- RFIND-03: **verified.** PH-04-S01 reconciles the check/component/fixture/CI
  rows (171/212/214/239) and names the M1/M2/M4/M6 page roots.
- RFIND-04: **verified.** AC-08/PROOF-08/PH-04-S02 name the exact five fixed-group
  packages at minor.
- RFIND-05: **verified.** API-02/DEC-03/gate-mechanism note state exact-entry
  selection (`path.length === 1`).

## Facet Summary

- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [major] contract — `chg-GH-478-contract.yaml` AC-01 / PROOF-01 / gate-mechanism
   note (RFIND-06)
   Gap: The state target row is green on the base tree under the specified
   "joined usage, options and examples" test: the exact `state` entry's usage
   already carries `state migrate`, `--dry-run` and `--from-file`. PROOF-01's
   predicate ("the state row's already-present phrase fails on its missing
   `--dry-run` and `--from-file` tokens") and the note ("every row is red before
   the change") are false. AC-01's state vector ("appear as options") contradicts
   AC-01's statement, PROOF-01, API-02 and PH-03-S01, which test joined text, so
   the check cannot gate the option declarations PH-01 adds for state.
   Suggested remediation target: contract
   Suggested fix: require the tokens among the entry's `options` array (so state
   is red on base), or correct the base-red claim and re-scope the state row.

## Gate result

NOT_READY. RFIND-01's residual state-row gap is material (RFIND-06, category
`contract`, route `contract-author`); `test_traceability`, `ac_quality` and
`cross_artifact_consistency` fail. The verdict is `fail`. No human pause: the
only human input (the `irreversible` owner gate) is already published as open
item 1 and does not block delivery start. RFIND-02..05 are verified.
