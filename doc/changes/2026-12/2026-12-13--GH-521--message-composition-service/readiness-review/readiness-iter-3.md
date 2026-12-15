# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-521
Date: 2026-12-14
Pause Required: no

Targeted re-read of the delta only (contract revision 14 -> revision 15, addressing RFIND-09 and
RFIND-11), per `<review_scope>`. The delta is a pure work-phase renumber plus one stale-sentence
removal: no criterion, fact, proof, test case, decision choice, flag or note lost an identifier,
and no facet outside `plan_coverage`, `test_traceability`, `cross_artifact_consistency`,
`decision_capture` and `dod_defined` is touched. The other five facets reuse iteration 1/2 evidence
at the unchanged source revision.

## Evidence base

- Round earned and allowed: `jaiship review rounds allowed GH-521 --reader pre-code-reader --round 3`
  -> `allowed=no material_findings=1 large=yes ceiling=3`, reason "the third round of a large change
  needs the goal or a decision to have changed in between"; then
  `jaiship review rounds allowed GH-521 --reader pre-code-reader --round 3 --goal-changed` ->
  `allowed=yes`, reason "round 3 is earned by a material finding". The `--goal-changed` claim is
  evidenced by revision 15: DEC-07 (its `why` and third consequence) and DEC-10 (its `choice`,
  `why` and consequences) were both rewritten in the same revision that absorbs RFIND-09 and
  RFIND-11. The goal statement itself is unchanged; a decision changed.
- Bundle: `jaiship context bundle GH-521 --for pre-code-reader --ref GH-521`, revision 15,
  `sha256:72f74d335433e017899f11d596b2e0fbc288198c9291d3ff199b13021be72fb3`, shape=phased,
  flags=contract, thin-coverage, first-of-a-kind, data, irreversible, protected-path (six, unchanged).
  The bundle again reports `ticket` missing (tracker read not supplied); the ticket was read from the
  design of record at `tmp/gh-521-ticket.md` (Delivery phases, 5.7, 5.8, 5.11, 5.14).
- Delta read: `git diff --text 1d0eb8478~1 1d0eb8478` on the contract YAML (110 changed lines: 7
  phase ids, 25 step ids, AC-14, PROOF-14, TC-26, DEC-07, DEC-10, the three notes, and the
  revision/generatedBy headers). `jaiship contract show GH-521 --since-revision 14` names the six
  rewritten sections (set write).
- Verified at the revision-15 tree: `jaiship plan validate GH-521` -> `verdict=valid
  tier=full readyForDevelopment=true`; the machine answer projects phases to ids `[1,2,3,4,5,6,7]`
  with the acceptance/characterization phase first; `jq`-style id diff of revision 14 vs 15 shows
  zero lost `AC-`, `PROOF-`, `TC-`, `VFACT-`, `DEC-`, `API-`, `NG-`, `OQ-`, `RSK-` identifiers
  (AC-01..AC-20 contiguous, proofs 20, test cases 27, facts 14, decisions 10 + 2 open questions,
  APIs 8, non-goals 6, risks 7); `grep pm-notes` on the contract returns nothing; the only `PH-00`
  occurrence is the explanatory sentence in `dogfood-sequencing` that states the projection refusal.
  Recorded gate outcomes at head `1d0eb8478529d29510ec79cf2b08e0f8141cccdc`: `change.lint.v1` all
  pass (paths/commands/measures warn) and `change.preflight.v1` pass (typed-block skipped).
- Command allowlist unchanged: `.jaiship/config.yaml` `commandPolicy.allow` still admits exactly
  `bun test`, `bun run scripts/checks`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`,
  `git diff`; the delta touches no verify vector and preflight's `commands` gate reads pass.

## Finding resolution (round 2 -> revision 15)

- RFIND-09 (material, contract): RESOLVED. `plan validate` returns valid and
  readyForDevelopment=true; the seven phases project to unique ordinals 1..7; PH-01 (executor
  acceptance-author) is first and the ticket's six phases are PH-02..PH-07 in the ticket's order
  (ticket PH-01 context -> PH-02, PH-02 registry -> PH-03, PH-03 sanitizer -> PH-04, PH-04 producer
  migration -> PH-05, PH-05 landing/pr -> PH-06, PH-06 docs -> PH-07). Every step id carries its
  phase number (PH-01-S01..S02, PH-02-S01..S04, PH-03-S01..S04, PH-04-S01..S03, PH-05-S01..S04,
  PH-06-S01..S04, PH-07-S01..S04); `dependsOn` is consistent (PH-02<-PH-01, PH-03<-PH-02,
  PH-04<-PH-02, PH-05<-PH-03,PH-04, PH-06<-PH-05, PH-07<-PH-06). AC-14 and PROOF-14 read "after
  PH-05" (migration), TC-26 reads "so PH-04 shows" (sanitizer), DEC-07 cites PH-03/PH-06/PH-07,
  DEC-10 reads PH-01 before PH-02, PH-04-S01 removes the sanitizer, red at PH-01 and green at PH-06,
  and PH-04 updates the baseline; step actions that point forward name PH-07 (PH-03-S04, PH-06-S02);
  `dogfood-sequencing` reads from PH-05 and PH-06 and PH-07. No identifier was renumbered or lost.
- RFIND-11 (useful, contract): RESOLVED. DEC-07's `why` no longer asserts that the corpus case lints
  this change's pm-notes and its third consequence no longer says the missing phases block is
  reported to the PM; the `command-policy-bound` note lost the same sentence. Both now rest on
  shared-host repeatability alone, which is the reproducible fact.

## Round-1 findings and the confirmed set

RFIND-01..08 remain resolved under the new numbering (RFIND-01's transitive precedence is now
PH-01 -> PH-02/PH-04 with PH-01-S02 before PH-04-S01; RFIND-02's definitions path is now PH-07-S02;
RFIND-03's vectors are unchanged). The six confirmed flags and the AC-01..AC-20 set are unchanged;
AC-14's phase reference is the only criterion edited and it moved with its phase.

## Findings

No new finding.

1. [useful|minor] process — `packages/core/src/domain/contract-scope.ts:152-176` (RFIND-10, open,
   round 2)
   Gap: `phaseOrdinalOf` maps a zero-ordinal phase id (PH-00) to its 1-based position, so a contract
   whose first phase is PH-00 projects a duplicate ordinal. Outside this change's declared scope;
   revision 15 works around it by starting at PH-01 and documents the mapping in
   `dogfood-sequencing`. Recorded once at round 2 and not re-raised; the PM may accept it with an
   expiry and file a follow-up.
   Suggested remediation target: a separate work item (PM), not this contract.

## Bookkeeping

RFIND-01..09 and RFIND-11 are addressed in the artifacts but still read `raised` in the state: a
resolution is the fixer's write (`review finding resolve <ref> <id> --by <coder|pm> --step|--note`)
and this round's verdict closes what is resolved. RFIND-10 stays open as the PM's acceptance.
