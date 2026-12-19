# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-595
Date: 2026-12-19
Pause Required: no

Contract revision: 2 (shape phased, flags thin-coverage and irreversible), state `pre_code_read`.
Bundle: `sha256:871f4a09b8dcef13e3d6b63e0112e42e4ebfd717b77499c210641cf4514833fa` (`jaiship context bundle GH-595 --for pre-code-reader --ref GH-595`).
Plan source: `yaml:chg-GH-595-contract.yaml` (`jaiship plan validate GH-595` verdict valid, tier full, readyForDevelopment true).

## Facet Summary

- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: FAIL

## Findings

Grouped by root cause. Ids are the recorded `RFIND-` identifiers (round 1, reader pre-code-reader).

### Material

1. [material|major] plan_code_area_coverage — `chg-GH-595-contract.yaml#work.phases[PH-01].steps[PH-01-S02]` → `tests/structure/verify-gates-suite-map-contract.test.ts:69` — **RFIND-01**
   Gap: PH-01-S02 adds `verify.preflight-max-concurrent-commands` under `VERIFY_BRANCH.fields`, but the suite pins `expect(Object.keys(verify.fields)).toEqual(["suite-map", "tiers", "evidence-paths"])` ("the whole key set is pinned in its declared order"). The file is in no phase's `paths` (18 declared paths checked against the served `work` section) and its `work.impactAnswers` entry calls `VERIFY_BRANCH` "an unchanged surface".
   Suggested remediation target: contract (work).
   Suggested fix: declare the test as a PH-01-S02 write path with an action that extends the pinned key set (and its default-absent posture for the new key), correct the impact answer, cite the suite in PH-01 verify.

2. [material|critical] decision_capture, spec_completeness — `chg-GH-595-contract.yaml#goal.interfaces[API-2]`, `decisions[DEC-02]`, `work.phases[PH-02].steps[PH-02-S02]` — **RFIND-02**
   Gap: the reuse key's production half (`inputFingerprint`) is introduced but never defined: what is hashed, what is excluded, and what may be cached. Evidence that it decides correctness:
   - a contract revision is a commit, so a HEAD-based fingerprint re-runs all eight checks (the ticket requires that a re-run after a revision repeats only changed checks); a tree fingerprint must exclude the change folder (`packages/cli/src/production.ts:5188` already filters it for literals) and is then unsound for cited commands that read `doc/changes/**`;
   - port-read inputs are invisible to the per-check document projection: production `literals` re-reads work and step paths (`production.ts:5203-5207`) although `literalCheck` takes no document (`packages/core/src/domain/preflight.ts:843-894`); `typedBlock` and `milestone` come from the tracker (`production.ts:5242-5271`, `preflight.ts:1164-1167`, `1278-1281`);
   - the same-HEAD green → red → green flow pinned at `tests/structure/contract-production-composition.test.ts:2179-2259` and stated at `doc/spec/features/feature-preflight.md:160` turns on uncommitted working-tree edits of `.jaiship/config.yaml`: a fingerprint that does not see them replays the earlier verdict;
   - nothing forbids caching a `miss`, `error` or `skipped` result, so a cited command that timed out under load is replayed on an unchanged re-run and a re-run cannot clear it.
   No VFACT, DEC or proof covers this (PROOF-02 `notProven` admits the production port is not exercised).
   Suggested remediation target: contract (decisions, interfaces, work).
   Suggested fix: add a decision fixing the fingerprint inputs (HEAD plus the uncommitted working tree, and the change-folder treatment), the per-check projections including port-read document parts, that tracker-derived checks and every non-`pass` result are never reused, and what a reused `commands` check reports for its records' `durationMs`; cite `tests/structure/contract-production-composition.test.ts` in PH-02 verify.

3. [material|major] test_traceability — `chg-GH-595-contract.yaml#proofs.obligations[PROOF-02]`, `criteria[AC-02]` — **RFIND-03**
   Gap: PROOF-02 observes dispositions and reader-call counts through an injected double but never asserts that a warm run's whole report equals a fresh run's report modulo `disposition` and `durationMs` — the invariant the ticket names as the product risk ("a reused check must equal a fresh run … pinned by tests"). Three checks carry side outputs beyond `PreflightCheckReport`: citations → `docProposals` (`preflight.ts:696-712`, `1312`), commands → the reviewer records behind `report.commands` and `commandCounts` (`754-817`, `1298-1309`), literals → `report.literals` (`843-894`, `1310`). DEC-02 says a reused check "return[s] the stored report", so a reused run that drops the reviewer bundle, occurrences or proposals passes every proof. AC-02's clauses on the bounded, disposable `<changeFolder>/.local/preflight-check-cache.json` that writes no contract, open-items, finding or capsule artifact are observed only through the injected cache.
   Suggested remediation target: contract (proofs).
   Suggested fix: extend PROOF-02/TC-02 to whole-report equality warm versus fresh; add an obligation exercising the production composition (two production runs reuse, a working-tree edit re-runs, cache path, bound and git-ignore).

4. [material|major] dod_defined, cross_artifact_consistency — `chg-GH-595-contract.yaml#proofs.obligations[PROOF-04]`, `[PROOF-05]`, `criteria[AC-04]`, `work.phases[PH-04].steps[PH-04-S03]` — **RFIND-04**
   Gap: the ticket's headline Done condition (p95 ≤ 60 s on the idle reference tree for a 30-phase contract, recorded on the PR) gates nothing and is not validly measurable as specified.
   - `jaiship brief change GH-595` computes the definition of done as `unproven: PROOF-01, PROOF-02, PROOF-03, PROOF-04, PROOF-06, PROOF-08`: PROOF-05 (`requiredForMerge: false`) is already outside it, and PROOF-04 asserts no wall-clock bound.
   - No plan step reduces the eight checks' own time (the pool shortens only excluded cited-command time; reuse helps only re-runs) and no breach path is defined.
   - The PROOF-05 procedure fixes no cache state: once PH-02-S02's production cache exists, samples 2..N can be all `reused` with commands not executed and their `durationMs` replayed or undefined, so the exclusion arithmetic subtracts time not spent.
   - Preconditions unstated: an idle host (the 2026-12-19 CEO comment records dispatch "under the owner's weekend full-speed instruction"; this host runs parallel lanes), the provenance of the 30-phase contract, the measured build — although the ticket assigns the measurement to the lane.
   Suggested remediation target: contract (criteria, proofs, work).
   Suggested fix: state the measured condition (cold cache, every check `re-run`, cache cleared before each sample; warm reported separately); record the per-check and per-command p95 split, the remainder and the timed-out command count with host-idleness evidence; define the breach path (AC-04 unmet → follow-up ticket naming the dominant check); decide whether PROOF-05 is required or waived.

5. [material|major] system_spec_consistency — `chg-GH-595-contract.yaml#criteria[AC-06]`, `work.phases[PH-03]` — **RFIND-05**
   Gap: the ticket's context map names `feature-preflight.md` (KPI, architecture, reporting) and the preflight reference page (bounds, recording) as documents to reconcile in this change, but AC-06 and PH-03 enumerate only the additive statements, and the served `work` section never mentions the KPI (0 occurrences of "KPI", "60 s", "exactly once", "artifact byte"). Sentences the delivered behaviour falsifies can therefore survive every gate, and none is a doc-conformance required phrase:
   - KPI sentences at `feature-preflight.md:41` and `180` — ambiguous between a cold and a warm run once reuse exists;
   - "every cited command runs exactly once" (`:55`; `commands/preflight.md:65`, `77`) — false for a reused `commands` check;
   - "A pass writes no artifact byte" and the KPI "Preflight passes that write an artifact byte: 0" (`:40`, `41`, `59`, `97`) — false once `.local/preflight-check-cache.json` is written on a pass;
   - "The run reads one stored contract and nothing else from the change" (`:146`);
   - "identical inputs and injected facts produce byte-identical output" (`:180`) — false across cold and warm runs;
   - "its only cost is the cited commands it executes once each" (`:217`);
   - the stale-preflight risk (`:226`) — must extend to reused results.
   Suggested remediation target: contract (criteria, work).
   Suggested fix: list these sentences in PH-03-S01/S02 and assert their reconciled replacements in TC-06.

### Useful (no facet fails)

6. [useful|minor] spec_completeness — facts — **RFIND-06**: VFACT-01 cites "Lines 41 and 176" for the two KPI statements; at merge base `9ac2460e1` they sit at `feature-preflight.md` lines 41 and 180 (176 is the "No model call" NFR) and the intake note already records 180. VFACT-08's "enforcing no cache or clock options" overstates (`tests/fixtures/contract/preflight/harness.ts:172-194` has no such options). The note `flags-and-release-boundary` says "flags.active is empty in this authored revision" while revision 2 carries `thin-coverage` and `irreversible`. Fix on the next revise.
7. [useful|minor] ac_quality — `criteria[AC-03]`, `interfaces[API-3]`, `proofs[PROOF-03]` — **RFIND-07**: no valid domain for the cap (0, negative, fractional, non-number) and no refusal; precedent `lane.max-concurrent-lanes` is an integer ≥ 1 else `config.value.invalid` (`packages/core/src/config/catalog.ts:1048-1054`); PROOF-03 proves only the default and only with no declaration, not under this repository's own partial `verify:` declaration nor a non-default cap. Note also the 120 s per-command bound (`feature-command-policy.md:167`) under two concurrent test processes.
8. [useful|minor] test_traceability — `proofs[PROOF-01]` — **RFIND-08**: asserts only "non-negative integer", so a constant 0 passes AC-01 although the injected clock is a given the predicate never uses; assert exact deltas from a stepping clock.
9. [useful|minor] process — ticket GH-595 — **RFIND-09**: the ticket body still carries the superseded "Actual" figures replaced by the 2026-12-18T11:37Z correction comment (7.6 h over 66 calls, median 174 s, p90 918 s, maximum 2,626 s, 23 of 66 calls outliving the caller timeout, coder calls median 0.2 s); the contract carries no VFACT for the measured window.
10. [useful|minor] process — lane tooling — **RFIND-10**: `contract classify GH-595` (read) proposes `first-of-a-kind` on the change's own contract path; `context bundle` printed a 606-byte digest of a 23,869-byte bundle so eight `context get` fetches were needed (`brief change` read telemetry 400% against a 10% target). No tracking ticket found.
11. [useful|minor] process — `packages/cli/src/output/preflight-text.ts:65-75` — **RFIND-11**: byte-bound-only truncation drops lines without the `truncated=true totalLines` notice (`tests/checks/contract-bounds.test.ts:286-290` covers only the line-bound case); this change adds 20–40 bytes per line. Pre-existing and forbidden to this change by NG-01; no tracking ticket found.
12. [cosmetic|nit] ac_quality — **RFIND-12**: `lint change` warnings only (criteria average 79 words, three notes over the 120-word guide, five `ci-mirror-missing`).
13. [useful|minor] process — `packages/core/src/messages/validate.ts:104` — **RFIND-13**: `review finding add-batch` cannot land ten or more findings in one commit (the `Findings:` trailer is unwrapped; twelve ids = 128 characters against the 100 bound), so this round's single batch was refused with nothing applied and landed as two commits. No tracking ticket found.

## Decision routing

- `change` (change docs): the production fingerprint and cache rules (RFIND-02) and the KPI measured condition and breach path (RFIND-04) belong in the contract's decisions; the cap default stays at 2 per the ticket's interim owner rule — GH-582 is OPEN (`gh issue view 582`) and no gate-battery cap key exists in the catalog, so DEC-03 and OQ-01 hold and no pause is required.
- Owner input, later in the lifecycle (not a readiness pause): the `irreversible` sign-off with the rollback plan is due by `pr` (`brief change`: "unmet: a rollback plan, sign-off"; `blockers list GH-595` revision 0) — the flag is triggered by `.changeset/**`, which every release-affecting change adds; DEC-05 already records the rollback.
- No `system` / precedent-setting decision surfaced.

## Reproduction record

Established (read or run, read-only):

| Fact | Evidence | Observed |
|---|---|---|
| Report types carry no duration | `packages/core/src/domain/preflight.ts:135-142`, `145-175`; `command-policy.ts:237-245`; `events.jsonl` sequences 3, 4, 6, 7, 13 | real `gate.outcome` payloads carry only `gateSet`, `headSha`, `gates[{gateId, verdict, reason}]` |
| Cited commands run one at a time | `preflight.ts:764-766` | `for (const cited of citedCommands(document)) { … await runtime.runCommand(cited) }` |
| KPI location | `grep -n '60 s' doc/spec/features/feature-preflight.md` | lines 41 and 180 (ticket and VFACT-01 say 176) |
| TC-NFR-006 shape | `bun test tests/checks/contract-performance.test.ts` (allowlisted) | 1 pass, 217 expects; `samples=200 p50=1.81ms p95=3.89ms budget=60000ms runner=bun 1.4.4; node 26.3.0; cpus 16; platform linux`; breach only logged (`:113-119`) |
| Cited build | `git cat-file -t 5bfdb994d`, `git merge-base --is-ancestor` | commit of 2026-12-17, ancestor of HEAD; merge base `9ac2460e1` |
| Owner decision precondition | `gh issue view 582` | OPEN; no cap key in `catalog.ts` / `defaults.ts` |
| Tool state | `plan validate`, `lint change`, `workflow status`, `review rounds allowed`, `brief change` | valid / pass (warnings only) / `pre_code_read` / round 1 allowed, ceiling 3 / DoD computed without PROOF-05 and PROOF-07 |
| Pool needs no runner edit | `packages/adapters/src/host/command-policy-runner.ts:202-282`; `command-policy.ts:266-272` | runner stateless per invocation; `decisionId` derived from verdict, origin and argv |

Not checked (gaps, not assumptions):

- The historical wall-time figures (ticket body and correction comment): no read-only command exposes per-call preflight durations; not reproduced.
- The idle reference-tree 30-phase p95: not measured — this host runs parallel lanes under lock contention, and `jaiship preflight` appends `gate.outcome` at a new head, so it was not run. Observation about this host only: every trivial `jaiship` read cost about 10 s of envelope time (bundle `timing.totalMs` 10163).
- The split between the eight checks, cited commands and waits: unknown (the ticket's own unknown); the correction comment shows wall time the KPI excludes.

## Commits landed by this round

- `041d47038b8069aaedf5ce0af406acae2c1cec66` — `review finding add-batch` (RFIND-01 … RFIND-05), first attempt a transient `state.lock.busy`, retried once.
- `9b53af72c0d22b4170922d9c328da7719311cfce` — `review finding add-batch` (RFIND-06 … RFIND-13), same retry.
- A twelve-entry single batch was refused first (`fallback.internal: the trailer line is 128 characters`) and applied nothing.
- The verdict is recorded by `jaiship review verdict GH-595 --reader pre-code-reader --round 1 --verdict fail`.

## Next

`@pm`: `jaiship workflow reopen GH-595 contract --reason RFIND-02` (blocking findings RFIND-01 … RFIND-05); the author revises the contract, then the change re-enters `pre_code_read`. Open items for the PM: the unconfirmed `first-of-a-kind` proposal (RFIND-10), the uncommitted lint `gate.outcome` line in `events.jsonl` that predated this round, and the `irreversible` sign-off due by `pr`.
