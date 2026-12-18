# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-543
Date: 2026-12-16
Reader: pre-code-reader (readiness-reviewer)
Contract: chg-GH-543-contract.yaml revision 27 (round 1 read revision 2), shape phased, tier full
Bundle: sha256:40ba9b2feef2bd51933d370333c338ded9a8154f82c4375afb378d5fd8103eac
Flags: contract, thin-coverage, first-of-a-kind, environment-bound, irreversible, protected-path, data, security
Pause Required: no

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

No facet carries a material finding. Four useful and one cosmetic finding were raised this round (RFIND-12 to RFIND-16); none fails a facet and none earns a further round. The four material findings of round 1 (RFIND-01 to RFIND-04) are withdrawn as addressed by revision 27, so no material finding stands.

## Scope of this round

A re-review of the delta from revision 2 to revision 27, widened to every facet because the delta changes scope (phase PH-01 and AC-11 to AC-13 added), interfaces (API-2 host-local store, API-4 timing seams, API-5 batched writes, the fence-wait clamp), assumptions (NG-04 and NG-05 rewritten) and risks (Risk 1 rewritten, Risk 3 added). Source was read at head 62b9ecbb2 on branch `fix/GH-543/step-done-latency-budget`.

## Reproduction

Established, with the command or line read:

- Ticket: `gh issue view 543 --json ...` returns an OPEN issue, labels bug and priority:medium, milestone M6: Efficient change delivery, no comments, updatedAt 2026-12-15T04:51:40Z. Its three acceptance criteria are unchanged: median under 30 s and p90 under 90 s on a five-lane host, per-part telemetry, `pnpm check` green.
- `jaiship context bundle GH-543 --for pre-code-reader --ref GH-543` prints a manifest only: revision 27, eight sections, `missing: ticket`. Seven sections were fetched with `jaiship context get` plus the `notes` section; `--section ticket` still refuses `change.schema.invalid` (RFIND-10, not re-raised).
- `jaiship plan validate GH-543` returns valid, artifact `yaml:chg-GH-543-contract.yaml`, tier full, readyForDevelopment true.
- `jaiship lint change GH-543` returns pass with warnings on paths, commands and measures. The re-run appended `gate.outcome` sequence 51 (`change.lint.v1`) to `events.jsonl`; that tool-owned line is carried by commit ee709b5b8.
- `jaiship review rounds allowed GH-543 --reader pre-code-reader --round 2` returns allowed, ceiling 3.
- `jaiship brief change GH-543` reports every add-on `met: false`, which is the not-yet-delivered state. Scheduling was verified in the contract: PH-01 (acceptance-author, first in array and id order, `dependsOn: []`) carries acceptance tests written first and the 12-writer concurrency rehearsal; PH-02-S01 carries the characterization baseline and names `cmd-inventory`; the `docs-changeset-and-scope` note names the remaining review, gates and PR add-ons.
- The recorded post-revision outcome stands at `events.jsonl` sequence 50: `change.preflight.v1` at head d6bc8a65e, six gates pass, typed-block skipped. The preflight itself (58 commands) was not re-run.
- The PH-01 claim about the gate holds: `package.json` `typecheck` is `pnpm -r typecheck && pnpm exec tsc -p tests/types/tsconfig.json`, every package tsconfig includes `src` only, and the `ts-typecheck` job runs `pnpm typecheck`, so `tests/acceptance` is neither compiled nor executed by the phase's gate. `tests/acceptance/` already holds eight suites and no inventory pins that path.
- Base mechanism, still present: `packages/cli/src/production.ts:11391-11420` awaits `runPreflight(preflightRuntime, ref)` in `admission`; `packages/cli/src/commands/step.ts:383` awaits admission before the already-done return at :405-413.
- Doc-conformance pins: the GH517 row requires three phrases on `feature-preflight.md`, exactly the ones PH-05-S01 retains until PH-06; no pinned phrase covers synchronous commit telemetry, fences or cited commands. No page outside the nine documents states the step done admission guard (grep over `doc`, `.opencode`, `AGENTS.md`).
- No existing test drives production `step done` through the production composer; the five suites that call the step handler inject test runtimes, so the admission swap breaks no suite outside the declared paths (`admission-preflight`, `step-handover-required`, `event-time-refusal`, `step-done-event` and `compaction-boundary` are the five). `tests/structure/port-contract-inventory.test.ts` does pin every export of every `packages/core/src/contracts/*.ts` module (RFIND-12).
- Commit-effect order: `packages/cli/src/edge.ts:1228` readTree, :1238 beginCommitEffect, :1256 in-flight, :1266 runCommitAct, :1278 appendCommandReceipt, :1292 applied (RFIND-15).
- `change.ref.unresolved` is already the generic preflight-miss code (`feature-preflight.md:53`), so its reuse for an absent outcome adds no new imprecision.
- Measurements on this host (16 cores, load average 14 to 21): `bun test tests/structure/contract-production-composition.test.ts` exits 0 in 19.16 s wall on base; `jaiship --version` takes 0.42 s wall; `jaiship review rounds allowed ... --json` reports `timing.totalMs` 157 ms against 2.30 s wall; a `context get` refusal reports 9189 ms against 12.27 s wall. The tree was clean after each run.

Not reproduced:

- The ticket's 3.0 and 3.2 minute medians and 5.4 minute p90. That harness telemetry is not reachable through a typed command and `step done` was not run because it writes. The inline mechanism above is consistent with the numbers but is not a measurement of them.
- The latency of a `step done` after this change: no code exists yet. The duration of TC-10 and the prelude of a real call are unmeasured (RFIND-13, RFIND-14).

## Round-1 finding dispositions

Each was withdrawn by the raising role after the revision was read against source (`jaiship review finding withdraw GH-543 RFIND-nn --by pre-code-reader`, one commit each).

| Finding | Disposition | Evidence in revision 27 | Commit |
|---|---|---|---|
| RFIND-01 material, add-ons unscheduled | withdrawn | PH-01 acceptance-author first with `tests/acceptance/step-done-latency-budget.acceptance.test.ts` and the 12-writer rehearsal (PH-01-S02); AC-13, PROOF-13, TC-12; PH-02-S01 characterization baseline; DEC-08; no command vector cites the acceptance file | 63b6a6e8e |
| RFIND-02 material, ticket AC-1 unproven | withdrawn | AC-11, PROOF-11, TC-10 (five concurrent lanes, at least 50 samples, nearest-rank median under 30000 ms, p90 under 90000 ms); NG-05 rewritten; breaches evaluated against observed durations; AC-12 bounds fence waits at 2500 ms; VFACT-16 added | 86b2f1603 |
| RFIND-03 material, trust shift unrecorded | withdrawn | DEC-01 records the removal of the fresh re-check, the executor-attested verify verdicts and the replacement controls; NG-04 rewritten; Risk 1 no longer rests on an only-duplicated premise; OQ-03 added | 0594d0222 |
| RFIND-04 material, guard pages undocumented | withdrawn | `goal.docs` and PH-05 paths carry nine documents including `feature-preflight.md` and the M6 `workflow.md`; AC-09 and TC-09 cover them | 4b803b85e |
| RFIND-05 useful, split not exhaustive | withdrawn | Eight parts with `remainderMs`; start and end of each part in the `latency-budget-and-fields` note; totalMs equals their sum | 90f63089b |
| RFIND-06 useful, commitlint timeout lowered | withdrawn | Default stays 15000 ms (DEC-02, AC-06, Risk 4) | 1984ae62a |
| RFIND-07 useful, red refusal not actionable | withdrawn | AC-02 names the recorded gate id and reason and the next command `jaiship preflight <ref>`; a rerun executes no cited suite | 3fd626c1a |
| RFIND-08 cosmetic, six versus seven | withdrawn | Goal, criteria, proofs and PH-03 say eight-part | f8ff881b5 |
| RFIND-09 useful, stray and unbounded paths | withdrawn | PH-06 declares two paths; PH-04-S02 is bounded to three named files | c6ec17a5b |

RFIND-10 and RFIND-11 (process, routed to the PM) stay open and are not re-raised.

## Findings

Recorded through `jaiship review finding add`, one commit each.

1. [useful|major] plan_code_area_coverage — contract#work PH-02 paths, API-3 — RFIND-12
   Gap: PH-02-S02 adds exports to `packages/core/src/contracts/step.ts`, and `tests/structure/port-contract-inventory.test.ts:134` asserts "the live surface equals the fixture in both directions" over `tests/fixtures/ports/v1-contract-inventory.json`, whose `step.ts` entry lists 11 exports. No phase declares the fixture, no cited command runs that suite, and GH-532 touched the same fixture for its telemetry constants.
   Suggested remediation target: contract.
   Suggested fix: add the fixture to PH-02's paths (or path-sync it when found).

2. [useful|major] spec_completeness — contract#criteria AC-11, PROOF-11, TC-10, note latency-budget-and-fields — RFIND-13
   Gap: the proof measures a narrower window than the ticket reports. `totalMs` starts at `doneHandler` entry and TC-10 drives `step done` in-process, while the ticket's baseline is whole shell-call time. About 2 s of every real call precedes the handler window (157 ms against 2.30 s wall above), no VFACT measures the `step done` prelude, and AC-11 does not say whether the five lanes contend on one state shard.
   Suggested remediation target: contract.
   Suggested fix: start the telemetry clock where the envelope's `timing.totalMs` starts (`packages/cli/src/index.ts:767`) so composition lands in `remainderMs`, or add one process-level sample; state the window and the shard topology in AC-11.

3. [useful|major] plan_coverage — contract#decisions DEC-09, work PH-04-S01 — RFIND-14
   Gap: TC-10 puts at least 50 real `step done` calls under five concurrent lanes into the cited `cmd-prod` vector, which base-tool admission executes under the 120 s command-policy timer (`packages/adapters/src/host/command-policy-runner.ts:31`) at every `step done` from PH-04-S01 on. The base suite takes 19.16 s wall here, leaving under 101 s for the protocol, and the contract declares no runtime bound, test timeout or fallback placement.
   Suggested remediation target: contract.
   Suggested fix: bound the protocol so `cmd-prod` stays well under 120 s and declare the test timeout, or host TC-10 in a suite no command vector cites.

4. [useful|major] ac_quality — contract#criteria AC-12, PROOF-12, TC-11, Risk 3 — RFIND-15
   Gap: "without partial state or commit write" cannot hold at the second fence acquisition: the commit lands in `runCommitAct` (`edge.ts:1266`) before the receipt and applied batch (:1278, :1292). A refusal there leaves a landed commit with accepted and in-flight records; the guarantee holds only for the pre-commit acquisition.
   Suggested remediation target: contract.
   Suggested fix: scope the no-write guarantee to the pre-commit acquisition and state the second-acquisition outcome (landed commit, in-flight effect reconciled by the DM-18 redrive, rerun returns alreadyDone).

5. [cosmetic|nit] cross_artifact_consistency — contract#criteria AC-09, PROOF-09, TC-09, work PH-05, PH-06-S01 — RFIND-16
   Gap: these enumerate the nine documents as "five feature pages" plus two reference pages and one guide, which counts eight; `goal.docs`, the PH-05 paths and DEC-07 list six feature pages.
   Suggested remediation target: contract.
   Suggested fix: say six feature pages.

Observation, not a finding: the header of `tests/behaviour/preflight-admission.test.ts` still reads "admission re-runs the same checks on the current base". The file tests `runPreflight`, whose behaviour NG-01 keeps, so the test stays green; only the comment reads stale once `step done` admits from a recorded outcome.

## Decision routing

- `change`: recorded in the contract. The evidence semantics of the step commit (DEC-01), the proof form of ticket AC-1 (DEC-09) and the add-on schedule (DEC-08) are change decisions; OQ-01 to OQ-03 carry defaults.
- `system` (proposed, PM to judge): removing the independent re-verification of cited commands at every `step done` changes the evidence model for every change in every repository on the tool. OQ-03 defaults to no record in this change and leaves the routing to the PM. A decision record under `doc/decisions/**` authored through @decision-advisor is the fitting home, ideally before merge.
- `needs_human_input`: none. No pause flag.

## Tooling notes for this round

- `review finding add-batch` was not used (RFIND-11); five adds and nine withdrawals landed as fourteen commits, about 30 to 41 s each.
- Re-running `lint change` appends a `gate.outcome` event to the capsule. A reader re-running that gate should expect the next review-family commit to carry the line.
- A background `bun test` of one cited suite left the tree clean; scratch output went to the git-ignored `tmp/`.

## Next command

`jaiship workflow next GH-543` (the fold reads the recorded verdict).
