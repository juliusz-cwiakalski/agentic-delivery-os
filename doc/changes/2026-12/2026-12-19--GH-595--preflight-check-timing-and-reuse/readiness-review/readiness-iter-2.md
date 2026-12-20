# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-595
Date: 2026-12-19
Pause Required: no

Contract revision: 3 (shape phased, flags thin-coverage and irreversible), state `pre_code_read`.
Bundle at revision 3: `sha256:c7fce4c91caa0457f2d1c94b2f3f45b3347f52999c5bfa0c0d1dfcd9c91704d0` (`jaiship context bundle GH-595 --for pre-code-reader --ref GH-595`).
Base of this re-review: revision 2, read in round 1 at head `34d1ac9d5` (`readiness-iter-1.md`, bundle `sha256:871f4a09…`).
Plan source: `yaml:chg-GH-595-contract.yaml` (`jaiship plan validate GH-595` verdict valid; `jaiship lint change GH-595` pass, warnings only).

## Scope of this round

Delta re-review of revision 2 → 3. Source is unchanged since the round-1 head (`git diff --stat 34d1ac9d5..HEAD -- . ':(exclude)doc/changes/**'` is empty), so source evidence from round 1 is reused at the same revision and only the contract was read again. The delta changes `goal.scope.in`, all three interfaces, a non-goal and DEC-07, so every facet was re-evaluated from the prior findings.

Section delta: goal — statement, scope.in, API-1, API-2, API-3, NG-04; facts — VFACT-01, VFACT-08; criteria — AC-01 … AC-06; decisions — DEC-02, DEC-03, DEC-04, new DEC-07; proofs — PROOF-01 … PROOF-05, new PROOF-09; work — PH-01 goal and PH-01-S02, PH-02 (new PH-02-S04), PH-03, PH-04, two new verify commands `cmd-verify-gates-suite-map` and `cmd-production-composition`, two corrected impact answers.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Three facets fail on one material finding (RFIND-14, one root cause).

## Round-1 findings at revision 3

| Id | Verified at revision 3 | Result |
|---|---|---|
| RFIND-01 | `PH-01-S02` and the PH-01 phase paths carry `tests/structure/verify-gates-suite-map-contract.test.ts`; PH-01 verify adds `cmd-verify-gates-suite-map`; the step pins the key set `[suite-map, tiers, evidence-paths, preflight-max-concurrent-commands]` with the new field default-absent; both impact answers are rewritten | gap closed |
| RFIND-02 | DEC-07 defines the production fingerprint (HEAD tree content plus uncommitted modifications, deletions and untracked files outside the change folder, `.local/**` excluded), per-check projections with port-read parts, typed-block and every non-pass result never reused, reused command records `durationMs` 0; PH-02 verify cites `cmd-production-composition`; PH-02-S04 is declared | gap closed as asked; the change-folder rule it introduced is RFIND-14 |
| RFIND-03 | PROOF-02/TC-02 assert whole-report equality including `docProposals`, `report.commands`, `commandCounts`, `report.literals`; PROOF-09/TC-07 cover the production composition and are in the computed definition of done | gap closed; TC-07's satisfiability is part of RFIND-14 |
| RFIND-04 | PROOF-05 is `requiredForMerge: true` and the brief lists it as unproven; cold cache cleared before each of at least 20 samples, every check `re-run`, cited commands excluded; split, remainder, timed-out count, host-idleness evidence, provenance and a separate warm run; breach files a follow-up ticket naming the dominant check before merge | gap closed; the closing mechanism is RFIND-15 |
| RFIND-05 | AC-06, PH-03-S01, PH-03-S02, PH-04-S01 and TC-06 enumerate `feature-preflight.md` lines 40, 41, 55, 59, 97, 146, 180, 217, 226 and `commands/preflight.md` lines 12, 65, 77, Recording and Bounds | gap closed; the line-146 replacement is falsified by DEC-07 (RFIND-14) |
| RFIND-06 | VFACT-01 cites lines 41 and 180; VFACT-08 reads "no cache, clock or concurrency-cap option declared at base"; the note claiming empty active flags is gone (flags section: active `thin-coverage`, `irreversible`) | gap closed |
| RFIND-07 | AC-03, API-3, PROOF-03: integer ≥ 1 else `config.value.invalid` for 0, negative, fractional and non-number; default 2 under the repository's partial `verify` declaration; a declared cap of 3; 120-second bound unchanged | gap closed |
| RFIND-08 | PROOF-01 asserts exact start and end deltas from a stepping clock, "not merely non-negative" | gap closed |
| RFIND-09, 11, 13 | accepted by the PM, settled | — |
| RFIND-10, 12 | raised, route `pm`, acceptance pending (PM-routed follow-ups) | not material |

The reader records findings and verdicts only; closing RFIND-01 … RFIND-08 in the tool is the PM's action.

## Findings

### Material

1. [material|major] cross_artifact_consistency, spec_completeness, system_spec_consistency — `chg-GH-595-contract.yaml#decisions[DEC-07]` (line 84), `work.phases[PH-02].steps[PH-02-S02]` (175), `[PH-02-S04]` (187), `criteria[AC-02]` (42), `[AC-06]` (46), `proofs.obligations[PROOF-09]` (101), `work.phases[PH-03].steps[PH-03-S01]` (207) — **RFIND-14**
   Gap: DEC-07 and PH-02-S02 hash every non-contract change-folder file into the `commands` check key. `events.jsonl` is such a file, and the tool appends to it on every recorded action: `contract.written` on every contract write, `gate.outcome` on every lint or preflight run whose head or gates changed, and an event on every phase, step and review action. So in production the `commands` check — the one that runs the cited commands — re-runs after every revision, commit or verdict change and is reused only from a third identical run. Evidence:
   - this change's capsule: revision 3 appended `contract.written` (seq 29), then lint and preflight appended `gate.outcome` (seq 30, 31; seq 36 is the lint run of this round);
   - `packages/cli/src/commands/preflight.ts:86-125` — the event key is reused only when the latest recorded outcome already matches `(gateSet, headSha, gates)`, otherwise a new `gate.outcome` is appended;
   - `tests/structure/contract-production-composition.test.ts:2195-2247` — the existing same-HEAD flow records one, two, then three `gate.outcome` events in `<root>/<changeFolder>/events.jsonl`, one per run.
   What it falsifies, by the contract's own words:
   - DEC-07's consequence "a contract revision commit changing only a cited path … changes only the citations projection, so citations re-runs and the six non-tracker passing checks reuse": the revision appends `contract.written`, so `commands` re-runs too;
   - AC-02's "two production runs reuse" and PROOF-09/PH-02-S04's "run preflight twice … the second consecutive run reuses passing non-tracker checks": the first run appends `gate.outcome`, so the second cannot reuse `commands`. A faithful implementation of PH-02-S02 cannot satisfy PH-02-S04 as written;
   - the line-146 sentence AC-06 and PH-03-S01 order the spec to state — the run reads the stored contract plus `.local` cache scratch and no other change artifact — while PH-02-S02 has the run read every non-contract change-folder file to hash them;
   - the ticket's requirement (lines 27 and 32) to reuse unchanged checks after a contract revision, for the dominant check, while every gate except PROOF-09 stays green (the unit obligation PROOF-02 injects the fingerprint and never exercises the rule).
   Suggested remediation target: contract (decisions, criteria, proofs, work).
   Suggested fix: in DEC-07, exclude the tool-written lifecycle files of the change folder — `events.jsonl`, the `chg-<ref>-` pm-notes, open-items and handovers stores, `candidates/**`, `readiness-review/**` — from the `commands` hash and keep the never-reuse rule for cited vectors that name a change-folder path; carry the same carve-out into API-2 and PH-02-S02, and add to PH-02-S04/TC-07 the case that a revision and a recorded `gate.outcome` leave `commands` reusable. If the author keeps the hash instead, AC-02, PROOF-02, PROOF-09, PH-02-S04, DEC-07's consequence and the line-146 sentence must say that `commands` re-runs after every recorded lifecycle event, and the PM must correct the ticket's reuse requirement with the owner.

### Useful (no facet fails)

2. [useful|minor] dod_defined — `chg-GH-595-contract.yaml#proofs.obligations[PROOF-05]` (line 97), `work.phases[PH-04].steps[PH-04-S03]` — **RFIND-15**
   Gap: PROOF-05 is `method: manual` with `requiredForMerge: true` and no command or test, a shape the tool can neither run nor pass. `resolveObligationRunCommand` returns no runnable command for it (`packages/core/src/domain/obligation-run.ts:185-190`); a whole-set `obligation run GH-595 --leg candidate` keeps every required obligation and returns that refusal at PROOF-05 (`obligation-run.ts:240-245`); the dod guard accepts a required obligation only as a fresh PASS or an authorized unexpired waiver (`packages/core/src/domain/workflow-state.ts:542-545`, `change-brief.ts:233-265`), recorded through `blockers answer GH-595 PROOF-05 --waiver --reason … --expires … --role …` (`.opencode/agents/pm.md:276`). The contract names a waiver only as the breach alternative, so a passing KPI also ends in a waiver whose reason must cite the PR measurement.
   Suggested remediation target: contract (proofs, work).
   Suggested fix: state the closing mechanism for the passing case (the PM verifies the PR measurement, then records the waiver citing it; on a breach only an owner-role waiver), and that obligations are run per `--id` (`.opencode/agents/reviewer.md:145`). GH-571's comparable operator measurement used `requiredForMerge: false` with a done-boundary check.

3. [useful|minor] spec_completeness — ticket GH-595 lines 27 and 32 against `chg-GH-595-contract.yaml#criteria[AC-02]` (line 42) — **RFIND-16**
   Gap: the ticket requires "the other seven checks reused" after a cited-path-only revision and "reuses unchanged checks after a contract revision"; AC-02, PROOF-02, DEC-02 and DEC-07 reuse six and always re-run the tracker-derived `typed-block` check because tracker state is outside the fingerprint. The narrowing is a recorded decision with a correctness rationale (a reused check must equal a fresh run), but the ticket text was not reconciled.
   Suggested remediation target: ticket (PM).
   Suggested fix: correct line 27 to six reused checks or record the owner's acceptance of the deviation.

## Decision routing

- `change` (change docs): the carve-out or the rewritten reuse claims (RFIND-14) belong in DEC-07 with the dependent criteria, proofs and work steps.
- `change` (ticket, PM): the seven-to-six reconciliation (RFIND-16).
- Owner input later in the lifecycle, not a readiness pause: the `irreversible` sign-off with the rollback plan is due by `pr` (unchanged from round 1).
- No `system` or precedent-setting decision surfaced. The cap stays at 2 per the owner's interim rule; GH-582 remains open.

## Reproduction record

Established (read or run, read-only):

| Fact | Evidence | Observed |
|---|---|---|
| Source unchanged since round 1 | `git diff --stat 34d1ac9d5..HEAD -- . ':(exclude)doc/changes/**'` | empty |
| Every contract write and gate run appends to `events.jsonl` | capsule `events.jsonl` seq 2, 5, 29 (`contract.written`), 3, 4, 6, 7, 13, 30, 31, 36 (`gate.outcome`) | append on each recorded action |
| Preflight append policy | `packages/cli/src/commands/preflight.ts:86-125` | new `gate.outcome` unless the latest recorded `(gateSet, headSha, gates)` already matches |
| One append per run at one HEAD in the production composition | `tests/structure/contract-production-composition.test.ts:2195, 2209, 2223, 2247` | 1, 2, 3 `gate.outcome` events across green, red, green-again |
| A required manual obligation has no PASS path | `obligation-run.ts:185-190, 240-245`; `workflow-state.ts:542-545`; `change-brief.ts:233-265`; `pm.md:276`; `reviewer.md:145` | refusal without a command; proven only by fresh PASS or authorized waiver |
| Precedent | read-only parse of the 51 stored contracts | 46 manual obligations, 42 required; GH-571's operator measurement is not required |
| The fingerprint needs no new code area | `packages/cli/src/production.ts:4448-4517, 4632` | `rev-parse HEAD^{tree}`, `status --porcelain`, `ls-files --others --exclude-standard` seams already exist |
| Tool state at revision 3 | `plan validate`, `lint change`, `brief change`, `review rounds allowed`, `review finding list` | valid / pass (warnings only) / DoD now includes PROOF-05 and PROOF-09 / round 2 allowed / 13 findings before this round |

Not checked (gaps, not assumptions):

- No warm production run was executed: no implementation exists yet. RFIND-14 is established from the contract text, the append policy and the existing suite's recorded appends, not from a running build.
- `jaiship preflight` was not run (it appends `gate.outcome`); the idle reference-tree 30-phase p95 and the historical wall-time figures remain unreproduced, as in round 1.
- Whether a cited command in this repository reads the change folder's lifecycle files was not enumerated; the never-reuse rule for vectors naming a change-folder path is the contract's stated guard.

## Process notes

- `jaiship lint change GH-595` run in this round appended one `gate.outcome` line (seq 36) that stayed uncommitted until the findings commit carried it.
- To parse the stored contracts with the repository's YAML library, a scratch script was written to the worktree root as `.local-manual-scan.tmp.ts` and removed in the same command; `git status` shows no residue. The permitted write locations are the `readiness-review/` records and the `review` family, so this is noted rather than repeated.

## Commits landed by this round

- `8c8e0ff24ad70ea6c54c204e316befbc96c5e7e3` — `review finding add-batch` (RFIND-14, RFIND-15, RFIND-16), first attempt, no lock retry needed.
- `cc3190d17` — `jaiship review verdict GH-595 --reader pre-code-reader --round 2 --verdict fail` (answer: `verdict fail round_earned=yes closed`).
- No `state.lock.busy` occurred in this round; no `workflow next` or `workflow reopen` was run.

## Next

`@pm`: `jaiship workflow reopen GH-595 contract --reason RFIND-14`; the author revises the contract (RFIND-15 with it if convenient), then the change re-enters `pre_code_read`.

Round 3 is not open yet. `jaiship review rounds allowed GH-595 --reader pre-code-reader --round 3` answered `allowed=no material_findings=1 large=yes ceiling=3 escalation=yes` with the reason "the third round of a large change needs the goal or a decision to have changed in between". The round opens once a revision changes the goal or a decision, which the DEC-07 fix does, and it is the last round under the ceiling; past it the PM or the CEO decides. So one revision should clear every open item.

Open items for the PM: closing RFIND-01 … RFIND-08 in the tool, the pending acceptances of RFIND-10 and RFIND-12, RFIND-16 on the ticket, and the `irreversible` sign-off due by `pr`.
