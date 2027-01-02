# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-442
Date: 2027-01-01
Pause Required: no

Contract revision 2 (bundle sha256:79ad282a0d3d246640155224650f2a12215d898409cdf2d71eae95c57372c4ff), state `pre_code_read`, round 1 (`review rounds allowed GH-442 --reader pre-code-reader --round 1` answered allowed=yes, reason: round 1 runs for every flagged or phased change). No prior readiness records existed; `review finding list GH-442` was empty before this round.

## Reproduction (what was established, how)

Ran/read before judging, per the ticket's reported behavior and facts:

- **T6 verdict mechanism reproduces live.** `jaiship contract conflicts GH-439 GH-442` returned `serialize / generated-or-lockfile / hard-lock`, 19 overlapping declared paths, `order GH-439 -> GH-442`, schema `delivery.contract-conflicts.v1` — the exact prediction the audit recomputes, stamped with the audit-time merge-base lock table (evidence for RFIND-03's timing note).
- **Engine and vocabulary delivered as VFACT-01 states.** `packages/core/src/contracts/contract-conflicts.ts:14` (`CONTRACT_CONFLICTS_SCHEMA_VERSION = "delivery.contract-conflicts.v1"`), verdict set `parallel|serialize|order` (line 25) with the header comment (lines 8-10) stating `order` and the two reserved classes "are never inferred from path-only input" — so the audit's misprediction/falseSerialize classification over predicted `parallel`/`serialize` rows is closed; no `order` classification gap exists. `packages/core/src/domain/contract-conflicts.ts:64` (`compileContractScope`), `:226` (`evaluateContractConflict`).
- **No conflicts verb exists (VFACT-02).** `packages/cli/src/commands/retro.ts:61` (`isRetroSubcommand = "collect" | "report" | "action"`), `packages/cli/src/help.ts:761` (usage `retro <collect|report|action <file|close|list>> [--level <name>]`). Current-truth docs pin that surface (`feature-retro-pipeline.md:24` "exactly `retro collect ...` and `retro report ...`"; `feature-cli-entrypoint.md:73`). The ticket's reported gap — nothing measures the verdict — is confirmed: the registry (`cli-command-registry.md:416`) still reads "Still planned: `blockers add`/`clear` and `retro conflicts`; none of those exists yet".
- **Design pack verified.** `04-cli.md:60` (the `retro conflicts <ref> --base <base>` row, retrospective/nothing/learning signal); `07-parallelism.md:108` ("The audit after landing"), `:116` ("a learning signal, not a gate"), `:131-132` ("The misprediction rate is the share of audits with an undeclared path or a false parallel" — evidence for RFIND-01); `14-review-decisions.md:140` (decision 59: "`plan audit` is `retro conflicts`, run after a change lands"), `:501` (T6 and T7 per decision 53); `09-open-points.md:1374-1397` (Q69 answered 2026-11-29, owner direction, decision 74); `17-roadmap.md:27` (T7 row, dependency T6 #439, done-when 100 percent), `:90` ("If fewer tickets are wanted").
- **Sibling tickets landed as the ticket asserts.** #439 (T6), #437 (T4), #443 (T8) all CLOSED on the tracker.
- **Bounds and pins as the facts state.** `ports.ts:505,508` (`ARCHIVE_BACKFILL_PAGE_SIZE` 25, `ARCHIVE_BACKFILL_MAX_PAGES` 40, `LandedRequestDiscoveryPort` non-closed); `tests/structure/changeset-additivity.test.ts:35` (`PINNED_CHANGESET_COUNT = 64`); `tests/checks/error-table-sync.test.ts:1812-1815` (231 entries). `jaiship plan validate GH-442` → valid / yaml contract / tier=full / readyForDevelopment=true.
- **Every proof target file exists**: `tests/behaviour/retro-output.test.ts`, `tests/behaviour/contract-scope-bridge.test.ts`, `tests/checks/doc-conformance.test.ts`, `tests/checks/help-guide-coverage.test.ts`, `tests/checks/reference-page-parity.test.ts`, `tests/structure/cli-edge-seam.test.ts`, `tests/structure/port-contract-inventory.test.ts`, `tests/structure/content-inventory.test.ts`, `tests/fixtures/projects/temp-repos.ts`; M1/M2 retro pages; git barrel (`packages/adapters/src/git/index.ts`); retro contract module (`packages/core/src/contracts/retro.ts`); edge/production composition seams.

What reproduction could not establish: the delivered audit behavior itself (nothing is implemented yet — the change is pre-code); fixture payload behavior is future test work, judged here only as contract text.

## Facet Summary

- spec_completeness: PASS
- ac_quality: FAIL (RFIND-02 material)
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL (RFIND-01 material)
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS (RFIND-05 useful)
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material|major] cross_artifact_consistency — chg-GH-442-contract.yaml#DEC-02 (line 76); RFIND-01
   Gap: The payload's `mispredictionRate` is defined over false-parallel rows only, while DEC-02 asserts it matches the design-pack formula that includes undeclared-path audits (`07-parallelism.md:131-132`, reproduced); drift-only audits are excluded from the numerator, so the rate the ticket's goal 1 names is not carried by the field that names it, and no criterion/proof traces the divergence.
   Suggested remediation target: contract (DEC-02, AC-05, goal statement, PROOF-05/TC-05)
   Suggested fix: Align the rate with the design pack (drift enters the numerator) or record the divergence as an explicit decision, redefine/rename the field, drop the false match claim, and update AC-05/PROOF-05 to the chosen definition.
2. [material|major] ac_quality — chg-GH-442-contract.yaml#DEC-04 (line 80); RFIND-02
   Gap: The verdict-carrier definition ("readable stored contract whose Work section compiles to at least one declared path") read strictly puts an unreadable-contract peer in `withoutVerdict` with no row, while PROOF-02/TC-02's fixture treats that same peer as a carrier with a `contract-unreadable` absence row and AC-02's own absence rule demands absence for unavailable data — two mutually exclusive payloads both pass the text, differing in what the 100-percent census covers.
   Suggested remediation target: contract (DEC-04, AC-02)
   Suggested fix: State the evaluation order: unreadable contract → `contract-unreadable` absence row inside the audit set; readable with zero declared paths → `withoutVerdict`; readable with ≥1 declared path → carrier row with complete data or head/diff absence.
3. [useful|minor] cross_artifact_consistency — chg-GH-442-contract.yaml#DEC-01 (line 74); RFIND-03
   Gap: "Reproducible byte-for-byte from the stored contracts" discloses only contract-revision drift, not the audit-time merge-base lock-table recomputation (reproduced: `contract conflicts GH-439 GH-442` → serialize/hard-lock over landed heads), so reported predicted verdict/lockClass can differ from the pre-landing consumed prediction.
   Suggested remediation target: contract (DEC-01 consequences)
   Suggested fix: One sentence disclosing the lock-table recomputation timing beside the revision caveat.
4. [useful|minor] ac_quality — chg-GH-442-contract.yaml#DEC-05 (line 82); RFIND-04
   Gap: "Store failures keep their delivered state identities" coexists with the closed `store-unreadable` absence reason without stating which failures stay command-level refusals and which become per-row absence rows.
   Suggested remediation target: contract (DEC-05)
   Suggested fix: One boundary sentence (a store the command cannot open → delivered identity; one peer's stored facts unreadable through a reachable store → `store-unreadable` row).
5. [useful|minor] plan_doc_update_coverage — chg-GH-442-contract.yaml#goal.docs (line 18); RFIND-05
   Gap: PH-02-S01 declares a second bounded non-closed read port in `ports.ts`, whose owning page `doc/spec/features/feature-adapter-ports.md` enumerates the substrate's bounded reads in its summary (line 9, naming `LandedRequestDiscoveryPort`), but the page is absent from goal.docs and its impactAnswers entry uses the generic backward-compatibility reason despite acknowledging "adding ... the bounded landed-diff read".
   Suggested remediation target: contract (goal.docs or the work section's impactAnswers entry)
   Suggested fix: Add `feature-adapter-ports.md` to goal.docs, or replace the generic impact answer with one addressing the new port declaration in the page's summary.

Non-material findings: 3 (RFIND-03, RFIND-04, RFIND-05 — each recorded with a `--non-material-reason`).

## Decision routing

No decision requires human input; Pause Required: no. OQ-01/OQ-02 carry defaults. The two material findings are contract-revision work for `@contract-author` (route=contract-author on both).

## Gate result

NOT_READY — `ac_quality` and `cross_artifact_consistency` each carry one material finding. Next remediation target: the contract (RFIND-01, RFIND-02). Next command for @pm: `jaiship workflow reopen GH-442 contract --reason RFIND-01` (and RFIND-02), after which the change re-enters `pre_code_read`; a further reading round must be requested with `jaiship review rounds allowed GH-442 --reader pre-code-reader --round 2`.

Records: findings `doc/changes/2026-12/2026-12-31--GH-442--audit-conflict-predictions/readiness-review/findings-round-1.yaml`; findings commit `07fe87a076aeabf6399f5cdf441b9ea06a880689` (one `review.findings.raised` commit carrying RFIND-01..05); verdict commit recorded by `jaiship review verdict` (see events.jsonl).
