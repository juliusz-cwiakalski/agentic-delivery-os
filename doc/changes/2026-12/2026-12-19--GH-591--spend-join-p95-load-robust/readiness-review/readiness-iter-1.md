# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-591
Date: 2026-12-19
Pause Required: no

Reader: `@readiness-reviewer` (pre-code-reader), round 1, state `pre_code_read`, shape `phased`, flags `thin-coverage`, `irreversible`.
Contract: revision 2, bundle `sha256:89582b2c43fecd31387369d6646886be62496288e9250eab41be2de66cb3c982`, read at head `5a401cf90` (base `9ac2460e1d`).
Ticket: GH-591 "TC-SPEND-011 p95 budget fails under concurrent gate-battery load" (OPEN, milestone M6), loaded with `gh issue view 591` because the bundle reported `missing: ticket — the tracker read was not supplied`.
Material findings: 0. Useful: 9. Cosmetic: 0. No state is reopened; no further round is earned.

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

## Reproduction

Commands were read-only on the repository. Scratch work ran from `/tmp/opencode/gh591/scratch/` through the admitted `bun test` vector against the base source; the worktree was left clean.

| Ticket fact or contract claim | Command or read | Observed |
|---|---|---|
| TC-SPEND-011 asserts wall-clock p95 from 3 samples under Bun's 5 s default (VFACT-01) | `tests/checks/spend-join-performance.test.ts:1-19` | 3 samples, `sorted(...)[1]`, `toBeLessThanOrEqual(2000)`, no timeout argument |
| Ticket: the gate fails on host contention | `bun test --timeout 60000 tests/checks/spend-join-performance.test.ts` | Pass in 3.42 s at load 8.5 of 16; **fail** `observed p95=2453.73ms budget=2000ms` (6474.69 ms) beside 8 sibling `bun test`/`pnpm typecheck` processes at load 11.6 to 16.3 |
| `joinSpendByRunId` filters all events per record (VFACT-03) | `packages/core/src/domain/spend-join.ts:146-157, 219-237` | `input.events.filter` inside `for (const record of input.records)`; one trailing pass for `missing` |
| Specs already claim a linear join (VFACT-04) | `feature-spend.md:307`, `feature-cost-join.md:177`, `nonfunctional.md:182` | As stated; the base implementation is quadratic |
| Proxy counting observes the join's reads (VFACT-07) | scratch A | 20 numeric-index `get` traps for a for-of plus a filter over 10 elements, Bun 1.4.4 |
| Base join trips the 160 000 bound after about 16 records (AC-01) | scratch B | Throws at read 160 001, after 16 complete records |
| Indexed join stays under the bound (DEC-02) | scratch C | Exactly 20 000 numeric reads per fold; 400 000 over 20 samples |
| Indexed prototype timing (VFACT-07, AC-03) | scratch D | p95 CPU 32.76 ms at load 10.5 and 45.21 ms at load 16.3 (67.11 ms with the Proxy); base CPU 0.92 to 1.36 s |
| Index preserves exact semantics (AC-03, DEC-02) | scratch E | 600 seeded fixtures byte-identical base against indexed: 1 200 attributed, 802 ambiguous, 2 395 missing, 1 804 unattributed, 865 divergence entries; runIds `__proto__`, `constructor`, empty; 395 fixtures with records sharing a runId |
| `process.cpuUsage()` in Bun 1.4.4 | scratch F, pid check | `{user, system}` microseconds; 300 ms spin read 304.8 ms CPU; process-wide (423 ms counted while a worker spun 400 ms and the main thread slept); `bun test` runs files sequentially in one process (same pid for two files) |
| Cited commands are base-green (VFACT-08, VFACT-09) | `cmd-join-perf`, `cmd-join-det`, `cmd-spend-behaviour`, `cmd-spend-perf`, `cmd-docs`, `cmd-changeset`, privacy and bounds suites, `pnpm typecheck`, `pnpm check:boundaries` | All exit 0 (1, 1, 12, 4, 124, 12, 2 tests; typecheck and boundaries clean) |
| Five-package minor lockstep changeset (VFACT-08) | `tests/structure/changeset-additivity.test.ts:100-131`, `scripts/checks/changeset/classification.ts:40-46`, `.jaiship/config.yaml:216-260` | `changeset.bump.not-minor` refuses a non-minor bump; testkit must be absent; body non-empty; `packages/**/src/**` is thin-coverage and `.changeset/**` is irreversible |
| Pins on the declared paths (VFACT-10) | `tests/structure/inventory.json:3299`, `tests/structure/spend-imports.test.ts` | Exports pinned as `[joinFigures, joinSpendByRunId]`; domain-purity pin present |
| Plan and lint | `jaiship plan validate GH-591`, `jaiship lint change GH-591`, preflight event sequence 7 | Valid, tier full, lint pass, all eight preflight gates pass |

Not established: an idle-host run was impossible on this shared host (load never below 7), so "idle" figures are the quieter-load observations cited above. The ticket's exact 2026-12-17 load was not reproduced; the sibling-process load above is a proxy for it. The delivered code does not exist yet, so every timing and equivalence row concerns the base implementation and a prototype built exactly as PH-01-S01 specifies.

## Findings

1. useful / minor — ac_quality — `chg-GH-591-contract.yaml#AC-01` (line 40), `DEC-01` (line 67), `PH-02-S01` (line 122) — RFIND-01
   Gap: the Proxy examination bound is never scoped to one fold. Scratch C: 20 000 reads per fold, so a shared counting Proxy throws at sample 9 on the correct join.
   Suggested remediation target: specification (AC-01, DEC-01) and delivery_planning (PH-02-S01).
   Suggested fix: state that the counter is reset or the Proxy re-created before each fold, or instrument one bound fold apart from the 20 timed samples.

2. useful / minor — test_traceability — `chg-GH-591-contract.yaml#PROOF-01` (line 82), `AC-01`, `PH-02` — RFIND-02
   Gap: the predicate claims an idle and a loaded verdict but no step or obligation records a loaded-host run, and the "documented concurrent gate-battery load" exists only in the ticket comment. Reproduction here supplies the missing evidence for the prototype: pass with at least 29x margin at load 16.3.
   Suggested remediation target: delivery_planning (one recorded loaded-host run of `cmd-join-perf` into pm-notes; reference load named in the test header).
   Suggested fix: add that step to PH-02, or narrow the PROOF-01 predicate to the deterministic argument.

3. useful / minor — cross_artifact_consistency — `chg-GH-591-contract.yaml#AC-03` (line 42), `DEC-02` (line 69) — RFIND-03
   Gap: the "genuine product over-budget" premise cites wall clock under contention, which the same contract rules a non-product signal (base CPU 0.92 to 1.36 s, inside the budget), and the criterion carries host-dependent prototype figures (12.98 / 13.33 ms) that measured 27 to 45 ms here.
   Suggested remediation target: specification (AC-03 wording; carry the same statement to the PR description).
   Suggested fix: rest the premise on the 100M examinations against the 160 000 bound, the spec's linear claim and quadratic scaling; make the closing clause budget-relative.

4. useful / minor — test_traceability — `chg-GH-591-contract.yaml#PH-01-S01, PH-01-S02` (lines 100, 105), `PROOF-03`, `TC-02` — RFIND-04
   Gap: TC-02 is the thin-coverage characterization test, yet the plan edits the source first, and no existing spend-join suite has records sharing a runId or a Map-hostile runId (scan of nine suites), so the specified fixture cannot kill the likely index mutants.
   Suggested remediation target: delivery_planning (PH-01 step order and fixture content).
   Suggested fix: write and run TC-02 green on base, then apply the index; add the shared-runId, interleaved non-sorted ambiguous, `__proto__`/`constructor` and divergence cases.

5. useful / nit — test_traceability — `chg-GH-591-contract.yaml#AC-02` (line 41), `PROOF-02` (line 83) — RFIND-05
   Gap: the test-header clause has no proof predicate; TC-03 pins docs and changeset only, TC-01 never reads the header.
   Suggested remediation target: test_planning (a header-phrase assertion in TC-03) or specification (drop the clause).
   Suggested fix: pin the header in TC-03 or remove the claim from AC-02 and PROOF-02.

6. useful / nit — plan_doc_update_coverage — `chg-GH-591-contract.yaml#PH-03-S01` (line 139) — RFIND-06
   Gap: front matter is not reconciled; the convention is commit `5814453f6` (`last_updated` bump, `related_changes` plus the change), and the doc-syncer prompt carries only the `related_changes` rule.
   Suggested remediation target: delivery_planning (PH-03-S01).
   Suggested fix: name `last_updated: 2026-12-19` and `links.related_changes` plus `GH-591` for the three pages.

7. useful / minor — decision_capture — `chg-GH-591-contract.yaml#DEC-01` (line 67), `DEC-05` (line 75) — RFIND-07
   Gap: first CPU-time-gated budget in the repository, offered to the GH-575 family, recorded only as a change decision.
   Suggested remediation target: pm (route a decision-record proposal to `@decision-advisor`, or a closeout decision handoff).
   Suggested fix: a TDR for load-robust timing gates that the family change cites.

8. useful / nit — process — `tests/behaviour/spend-phase-fallback.test.ts:2,31` — RFIND-08
   Gap: out of scope; `TC-SPEND-011` is declared by two suites and no ticket tracks it.
   Suggested remediation target: pm. Suggested fix: file a ticket to renumber one case.

9. useful / nit — process — `packages/cli/src/output/context-text.ts:29` — RFIND-09
   Gap: out of scope; with no resident state service `context bundle` prints no section content, so the reader fetched all seven sections and the brief scores the fetch rate at 175% against 10%.
   Suggested remediation target: pm. Suggested fix: file a ticket (print the served sections or name the output path).

## Decision routing

- `change`: DEC-01 to DEC-05 are recorded in the contract; OQ-01's default (no gated 1 000-record assertion) is consistent with NG-04 and the ticket.
- `system / precedent-setting`: RFIND-07 asks for a decision-record proposal; it does not block delivery.
- `needs_human_input`: none.

## Notes for the PM

- `irreversible` is correctly flagged (`.changeset/**`). The brief shows its two add-ons unmet: "a rollback plan" (due delivery) and "sign-off" (due pr). The rollback statement is present in AC-04, DEC-03 and PH-04-S03; the owner gate must still be materialized and signed before completion.
- `thin-coverage` is correctly flagged (`packages/**/src/**`); its "characterization tests first" add-on is position-met, and RFIND-04 asks that TC-02 actually run on base before the index edit.
- `lint change` passes with 18 non-gating warnings: 14 `ci-mirror-missing` (structural for every file-scoped `bun test` verify vector), one `change.paths.not-started`, one `change.impact.bounded` (the impact scan skipped `tests/checks/doc-conformance.test.ts` as oversized) and two `measure` warnings (criteria average 111 words against the 40-word guide; the DEC-01 note carries 146 against 120). The measure warnings are cosmetic and are carried by the lint output, so they are not raised as findings.
- Every finding is open and the definition of done requires each one settled (`resolve`, `accept` or `withdraw`) before closeout.

## Close

- Findings recorded in one batch: `review finding add-batch GH-591 --round 1 --reader pre-code-reader`, commit `08e6fcca3` (`fix(review): raise review findings`).
- Round closed with `review verdict GH-591 --reader pre-code-reader --round 1 --verdict pass`, commit `ff5697c05` (`fix(review): record pass review verdict`).
- Round 2 is not earned (`review rounds allowed ... --round 2`: `allowed=no material_findings=0`).
- State after the verdict: `pre_code_read`, guard "no material finding stands" satisfied; next: `jaiship workflow next GH-591`.
- No state is reopened. The remediation target is never `delivery`: RFIND-01, 02, 03, 05, 06 and 07 name `specification` or `delivery_planning` wording that the PM may apply now or settle by acceptance; RFIND-04 is applied by the coder in PH-01; RFIND-08 and RFIND-09 route to the PM as tickets to file.
