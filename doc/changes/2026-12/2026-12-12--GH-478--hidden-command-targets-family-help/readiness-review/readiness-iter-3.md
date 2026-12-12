# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-478
Date: 2026-12-12
Pause Required: no

Contract: `chg-GH-478-contract.yaml` revision 18, shape `phased`, flags
`thin-coverage` + `irreversible`, 4 phases. Bundle
`sha256:d260cbb41f6f37e37058393ed5a0b43c28c74d7d55c71bb3f0943674fcdfdbe7`,
`missing: none`. Re-reviewed delta is revision 10 -> 18 (earned third round,
`review rounds allowed ... --round 3 --goal-changed` returned
`allowed=yes material_findings=1 large=yes ceiling=3`); base `main-tools` tip
`5ef1c1c6`, branch `feat/GH-478/hidden-command-targets-family-help`.
`git diff main-tools...HEAD -- packages/cli/src/help.ts` is empty, so the base
help tables are unchanged from `main-tools`.

## Reproduction (before judging)

Worked from the revision-18 exact-family-entry join with a read-only probe
(`bun tmp/tmpdir/probe-r3.ts` importing `allHelpEntries` from
`packages/cli/src/help.ts`), applying the r18 rule — phrase in the joined
usage/options/examples and the page; each `requires` token must be the declared
flag token (first word) of an entry `options` line, never merely a usage line:

```
brief / "brief change"        phrasePresent=false   (no requires)          -> red on phrase; [brief, change] sub-entry (path len 2) does not count
step / "step handover"        phrasePresent=false   --phase decl=false --handover decl=false  -> red
lint / "lint change"          phrasePresent=false   --open-items decl=false --pm-notes decl=false -> red
lint / "--open-items"         phrasePresent=false                            -> red
spend / "spend change"        phrasePresent=false   --by decl=false (and not in usage) -> red
state / "state migrate"       phrasePresent=true    --dry-run decl=false inUsage=true; --from-file decl=false inUsage=true -> red ONLY on the missing option declarations
```

Base `state` entry options are `--foreground`, `--file <path>` (help.ts:1434-1437);
base `state` usage already carries `state migrate <ref> [--dry-run]` and
`state apply <ref> --from-file <ops.yaml>` (help.ts:1429-1430). Base `spend`
entry options are `--ref`, `--phase`, `--breakdown`, `--amplification`
(help.ts:676-679); it declares no `--by`. The five pages exist; the M6
`state.md` page already carries `state migrate` (line 10), and the M1 `spend.md`
page already carries `spend change` (line 77), so those page-side phrases pass
on base.

## Delta audit (rev 10 -> rev 18)

`git diff --text 9870d52d0 a987a9268 -- chg-GH-478-contract.yaml` confines the
change to exactly the stated items: API-02, API-03, AC-01 statement + vectors,
DEC-03, PROOF-01, TC-01, PH-03-S01, PH-03-S02 and the `gate-mechanism` note,
plus the `revision`/`generatedBy` header. No other substantive change.
`flags:` is untouched (`active: thin-coverage, irreversible`; the `irreversible`
owner gate named by RSK-01/DEC-01 is unchanged). AC-02 and NG-01 still forbid a
handler, flag-parser, exit-code, envelope or error-identity change, and PH-01
edits only `packages/cli/src/help.ts`, so no behaviour change is implied.
Confirmed.

The option-token semantics is implementable: split one `options` declaration at
its first space and compare the token to the row's `requires` entry
(`--from-file <ops.yaml>` -> `--from-file`, `--dry-run` -> `--dry-run`), and the
page, when resolved through `pageFor(family)`, is phrase-only. Confirmed.

## RFIND dispositions

- RFIND-01 (material, coverage): **verified.** The check now requires every
  required token among the exact family entry's declared `options`
  (API-02/03, AC-01, PROOF-01, TC-01, PH-03-S01, gate-mechanism note), so it can
  detect the missing flag declarations, not just the phrase.
- RFIND-02..05 (useful): **verified in round 2**, untouched by this delta.
- RFIND-06 (material, contract): **resolved.** Under the r18 option-token rule
  the state row is red on base only because `--dry-run` and `--from-file` are
  absent from the `state` entry's `options` list (probe above), even though its
  usage already names both. AC-01's state vector, PROOF-01 and the
  gate-mechanism note now make that claim truthfully.
- RFIND-07 (material, contract, new): the same option-token rule resurfaces one
  gap the delta did not close. PH-01-S02 is unchanged from rev 10 and adds only
  the `spend change ... [--by ...]` **usage line** and an example; it declares no
  `--by` option. Under r18 a usage line never satisfies a `requires` token, so a
  tree delivered exactly as PH-01-S02 says leaves the spend row red and fails
  AC-01's spend vector, PROOF-01 and TC-01 (and PH-03-S02's `--by` assertion).
  PH-01's own verify (`cmd-entry-help` =
  `tests/behaviour/entrypoint-help-coverage.test.ts`) does not run the
  help-coverage check, so the gap would surface only at PH-03.

## Non-blocking observation

AC-01's statement still opens "Given one target row per family" while the
fixture declares six rows on five families (lint carries `lint change` and
`--open-items`). The vectors and API-03 disambiguate it, and the wording
predates the r10 review, so it is recorded here rather than raised as a new
finding.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [major] contract — `chg-GH-478-contract.yaml` PH-01-S02 (RFIND-07)
   Gap: PH-01-S02 adds the `spend change [--ref <ref>] [--phase <phase>]
   [--by role|phase|gate]` usage line and an example but declares no `--by`
   option. The r18 semantics (API-02/03, AC-01 spend vector, PROOF-01, TC-01,
   PH-03-S01/S02, gate-mechanism note) require the spend row's `--by` to be a
   declared option token in the `spend` entry's `options` list, and the base
   `spend` entry declares only `--ref`, `--phase`, `--breakdown` and
   `--amplification`. A tree delivered exactly as PH-01-S02 says therefore leaves
   the spend row red and fails TC-01/AC-01.
   Suggested remediation target: contract
   Suggested fix: In PH-01-S02, declare `--by` (for example
   `["--by role|phase|gate", ...]`, beside the unchanged `--breakdown`), so the
   delivered spend row is green under the option-token rule.

## Gate result

NOT_READY. RFIND-06 is resolved, but RFIND-07 is a new material contract finding
(route `contract-author`) that fails `plan_coverage` and
`cross_artifact_consistency`. No human pause is required: the only human input
(the `irreversible` owner gate) is already published as open item 1 and does not
block delivery start. The verdict is `fail`.
