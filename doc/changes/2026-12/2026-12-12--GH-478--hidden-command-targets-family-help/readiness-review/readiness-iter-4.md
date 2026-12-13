# Readiness Review Iteration 4

Verdict: READY
Work Item: GH-478
Date: 2026-12-12
Pause Required: no

Contract: `chg-GH-478-contract.yaml` revision 19, shape `phased`, flags
`thin-coverage` + `irreversible`, 4 phases. Bundle
`sha256:7afba60dc4323ad369ac9f815d213dc7e85c04a7649450f9c44b602cb667ae38`,
`missing: none`. Re-reviewed delta is revision 18 -> 19, the fourth and last
earned round; head `515be7d45`, branch
`feat/GH-478/hidden-command-targets-family-help`.

## Round authority

The ceiling raise is recorded: event sequence 61, commit `3f8a742d5`, the
`review.verdict` event the `rounds allowed --allow --reason` path writes (the
delivered round decision rides the verdict kind). Two facts about it, read from
the source and the state, belong in the record because they make the tool's own
answers look contradictory:

- `review rounds allowed GH-478 --reader pre-code-reader --round 4` answers
  `allowed=no`, `ceiling=3`, `escalation=yes`. The answer is computed by
  `reviewRoundsAnswerOf` from the contract and the folded findings only; it
  never folds a recorded raise, so this read can never return `allowed=yes` for
  a round past the ceiling, before or after a raise.
- The raise is stored under the same event key a `--verdict pass` at round 4
  produces (`changeRef, review.verdict, reader, round, 4, pass`). The raise and
  a pass verdict are one record. Nothing was fabricated: the raise is real, and
  the round is earned.

## Reproduction (before judging)

Verified read-only against the revision-19 contract and the repository source:

- `SPEND_CHANGE_FLAGS = ["--ref", "--phase", "--by"]` and
  `SPEND_CHANGE_BREAKDOWNS = ["role", "phase", "gate"]`
  (`packages/core/src/contracts/spend.ts:215,574`), so the `--by role|phase|gate`
  option PH-01-S02 now declares is the real `spend change` flag, not an invented
  one.
- The base `spend` help entry declares `--ref <ref>`, `--phase <phase>`,
  `--breakdown <field>` and `--amplification` (`packages/cli/src/help.ts:665-683`)
  and no `--by`; the `--by role|phase|gate` declaration is new and truthful.
- An enumerated, unbracketed option value is the established form in this table
  (`["--kind request|escalate", ...]`, `["--priority low|normal|high|urgent", ...]`,
  `help.ts:1004-1005,1055-1056`), and a sub-verb-only option declared on its
  family entry is too (`state` declares `--dry-run`/`--from-file`, `review`
  declares `--by` for its `finding` verbs). No format or convention drift.
- No test asserts an exact option set for `spend`; `reference-page-parity`
  checks page existence, command name and `--help`, not option parity, so the
  added declaration needs no page change.

## Delta audit (rev 18 -> rev 19)

`git diff --text 9693ea5d..HEAD` over the contract confines the change to
exactly three lines: the `revision` stamp, `generatedBy`
(`contract set` -> `contract revise`) and PH-01-S02. No other substantive
change. `flags:` is untouched (`active: thin-coverage, irreversible`,
`removed: []`), and the `irreversible` owner gate named by RSK-01/DEC-01 stays
open as `chg-GH-478-open-items.yaml` question 1. AC-02 still confines the
changed source to `packages/cli/src/help.ts` and forbids any path under
`packages/cli/src/commands`, `packages/cli/src/output` or `packages/core/src`,
and PH-01 edits static help data only, so no behaviour change is implied.

## RFIND dispositions

- RFIND-07 (material, contract): **resolved and closed.** PH-01-S02 now declares
  `--by role|phase|gate` in the spend entry's options list beside the unchanged
  `--breakdown <field>`. Under the r18 option-token rule the spend row's
  `requires: ["--by"]` is satisfied by the declared option token (`--by`), and a
  usage line is no longer asked to carry it. AC-01's spend vector, PROOF-01
  ("the spend row lacks the `spend change` phrase and the `--by` option"),
  TC-01, PH-03-S01 (fixture token `spend change --by`) and PH-03-S02 ("every
  required token is a declared option") agree. Recorded through
  `review finding resolve ... --by contract-author`, closed by the round-4
  verdict closure.
- RFIND-01 and RFIND-06 (material): **substantively closed at r19, still
  `raised` in the typed store.** The delta does not touch their sections; at
  r19 AC-01's statement and its state vector agree on declared option tokens,
  PROOF-01 and the gate-mechanism note carry the corrected base-red claim, and
  PH-03-S01/API-02/API-03 carry the option-token rule that closes RFIND-01.
  Rounds 2 and 3 verified both but never wrote the resolve, so the fold still
  reads them as standing.
- RFIND-02..05 (useful): verified in round 2; untouched by this delta; their
  routed roles close them with step evidence during delivery.

## State observation (not a contract finding)

`noMaterialFinding` is the `pre_code_read` exit guard, and it counts a
`resolved` finding as standing until a verdict closure closes it. Because
RFIND-01 and RFIND-06 were verified but never resolved, the guard still reads:

```
noMaterialFinding: met=false — open material finding(s): RFIND-01, RFIND-06
```

So `workflow next GH-478` will refuse even though every material gap is closed
in substance and this round passes. Their routed roles cannot break it
themselves — RFIND-01 routes to `coder`, and the coder runs in `delivery`, which
this guard gates — so the resolve has to be recorded by the role that owns the
round that verified them. The exact two commands, then the closure:

```
jaiship review finding resolve GH-478 RFIND-01 --by contract-author --note "<the round-3 verification, r18, stands at r19>"
jaiship review finding resolve GH-478 RFIND-06 --by contract-author --note "<the round-3 verification, r18, stands at r19>"
jaiship review verdict GH-478 --reader pre-code-reader --round 4 --verdict pass
```

The verdict replay is idempotent on its own key and appends only the new
closures, so re-running it after the two resolves closes them and turns the
guard green. RFIND-02..05 stay open by design until their routed steps land and
the `dod` state's `findingsClosed` guard reads them.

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

## Findings

1. [none] — no new finding at this revision. RFIND-07 is closed; RFIND-01..06
   carry no new gap, only the missing resolve records noted above.

## Gate result

READY for the pre-code gate on the artifacts: the revision-19 delta is the
declared three lines, the spend `--by` option is declared and truthful, the
criteria/proofs/tests/work agree with it, the flags are unchanged with the owner
gate open, and no behaviour change is implied. Verdict `pass` recorded at round
4; RFIND-07 closed. Delivery start additionally requires the RFIND-01 and
RFIND-06 resolves above, because the `pre_code_read` guard reads them as open
material findings.
