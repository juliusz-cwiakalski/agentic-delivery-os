# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-486
Date: 2026-12-11
Pause Required: no

## Reproduction

Ticket `GH-486` read through the tracker (`gh issue view 486`, state OPEN, labels
`change`/`in-progress`, milestone `M6: Efficient change delivery`). The bundle
reported `missing: ticket — the tracker read was not supplied`, so the ticket body
was loaded directly.

Established by reproduction:

- Host ledger `~/.jaiship-state/projects/agentic-delivery-os-gh-288-2c548742/ledger.default.jsonl`
  is 50,447,151 bytes / 50,231 lines (ticket recorded 49,141,888 bytes / 48,820
  records on 2026-12-10; the ledger has grown).
- `jaiship workflow status GH-486` measured twice: 16.97 s / 667,728 kB RSS and
  16.85 s / 666,548 kB (the ticket recorded 0.47 s / ~125 MB). The O(ledger) read
  symptom reproduces and is materially worse on this 50 MB ledger.
- Code reads confirm the contract facts: `appendRecord` calls `verifiedState()`
  (whole-file `edge.readText` + `verifyLedger` over every line) before appending
  and calls `strategy.afterAppend([...records, record])` (VFACT-01/02);
  `read`, `readRecords` and `checkIntegrity` all call `verifiedState()`
  (VFACT-03); `acquireFence` makes one non-retrying attempt (VFACT-05);
  `strategyFor` returns sqlite only for driver `sqlite`, which no composition
  selects (VFACT-04/07); the ledger is the six-field envelope with contiguous
  sequence (VFACT-08).
- `jaiship plan validate GH-486` → `verdict=valid`, artifact
  `yaml:chg-GH-486-contract.yaml`, tier `full`, `readyForDevelopment=true`.
- `jaiship lint change GH-486 --json` → **verdict `fail`, `reachedStep: paths`,
  `change.paths.unmodified`** at `work.phases[0].paths[0]` (`packages/core/src/state/edge.ts`)
  and 20+ further declared write paths. Base `13dc5e28480da5ccccaa0d1e2cf33acbca80f6ab`;
  the diff contains the four committed expected-red acceptance test files.
- The host-wide fence is real: the review writes below hit
  `commit.atomic-abort` / `summary: state.lock.busy` and landed only after
  backoff retries (RFIND-02 on attempt 2, RFIND-04 on attempt 3, RFIND-05 on
  attempt 2; the RFIND-01 first run failed 5 attempts before landing later). No
  finding failed to land.

Could not reproduce: the ticket's exact byte/record counts (ledger has grown),
append p50/p99 (the contract records bytes read, not latency), and a controlled
20-writer contention run (not run here; only the host-wide fence busy symptom).

## Facet Summary

- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material/major] cross_artifact_consistency / plan_coverage — `chg-GH-486-contract.yaml#work.phases[0].paths[0]` (RFIND-01, `process`)
   Gap: `jaiship lint change GH-486` fails `change.paths.unmodified` because the
   four committed expected-red acceptance test files are declared `write` paths,
   so the lint `deliveryStarted` heuristic treats delivery as started and flags
   every unmodified source path (`packages/core/src/state/edge.ts`, `ledger.ts`,
   `index.ts`, `runtime-edge.ts`, `contracts/state.ts`, `cli/commands/state.ts`,
   `production.ts`, `help.ts`, the state reference, the harness, and the PH-02
   paths). Preflight is green but does not cover this lint step.
   Suggested remediation target: contract (path declarations) + process (lint
   `deliveryStarted` heuristic).
   Suggested fix: exclude `edit: add` acceptance-test paths from
   `deliveryStarted` (or narrow/move the declarations) and re-run
   `lint change GH-486` to a pass; record a process item if the lint rule itself
   must change.

2. [material/major] cross_artifact_consistency / plan_coverage — `chg-GH-486-contract.yaml#API-5` (RFIND-02, `contract`)
   Gap: `state verify` is pinned by the accepted tests as a **no-positional-ref**
   verb over the invoking host store (`tests/behaviour/state-verify.test.ts:312,332,348`),
   but API-5 and `doc/planning/oss-tooling/milestones/m6/commands/state.md:31`
   ("One work-item reference per verb") do not declare the no-ref form or the
   target store. A coder following the contract can implement `state verify <ref>`
   and fail TC-04.
   Suggested remediation target: contract (API-5, AC-04/PROOF-04, PH-01-S02).
   Suggested fix: state that `state verify` takes no `<ref>`, opens the invoking
   host store, and amend the state command reference's one-ref-per-verb sentence.

3. [useful/minor] spec_completeness / test_traceability — `chg-GH-486-contract.yaml#PROOF-01` (RFIND-03, `coverage`)
   Gap: PROOF-01's predicate says "at most the declared cap", but no tail-window
   byte cap appears in AC-01/DEC-02; `tests/behaviour/state-append-tail.test.ts:40`
   hard-codes 256 KiB, so a different implementation window fails TC-01. The
   ticket's append p50/p99 benchmark at 10k/50k/200k is also not an AC or proof,
   and PROOF-02's `notProven` cites an unrecorded p99.
   Suggested remediation target: contract (AC-01, DEC-02, PROOF-01/02).
   Suggested fix: declare the tail cap and either require the p50/p99 evidence or
   record why the byte bound supersedes it.

4. [useful/minor] plan_coverage / test_traceability — `chg-GH-486-contract.yaml#AC-07` (RFIND-04, `coverage`)
   Gap: AC-07 says "every command that writes through the state port", but
   PROOF-07/TC-07 observe one writing command and PH-03-S04 touches only
   `packages/cli/src/production.ts` and `packages/core/src/state/index.ts`,
   leaving the audit store (`packages/cli/src/edge.ts`) and MCP store
   (`packages/mcp/src/serve.ts`) uncovered.
   Suggested remediation target: contract (AC-07, PROOF-07, PH-03-S04).
   Suggested fix: instrument at the store layer so every port writer is covered,
   or narrow AC-07 to the covered compositions and add the missing ones.

5. [useful/minor] spec_completeness / plan_coverage — `chg-GH-486-contract.yaml#goal.scope.in` (RFIND-05, `coverage`)
   Gap: `goal.scope.in` (and the ticket's scope item 1) promises "an optional
   open-time flag" for full verification, but no criterion, phase or step
   delivers it; only `checkIntegrity` and the `state verify` verb are planned.
   Suggested remediation target: contract (scope.in, AC-01/AC-04, PH-01).
   Suggested fix: add the flag to a criterion and a step, or drop it from
   `scope.in` with a recorded reason.

6. [material/major] system_spec_consistency / cross_artifact_consistency — `doc/spec/features/feature-state-layer.md#88` (RFIND-06, `contract`)
   Gap: AC-08/PROOF-08 only ban a literal "whole-ledger verify per read" claim;
   the current spec says a tear is "detected before any value returns", which
   DEC-01 makes false for size-fresh indexed reads (a same-size in-place tamper
   is caught only by explicit verify or a size-changing rebuild). The acceptance
   predicate does not require that sentence to be reconciled.
   Suggested remediation target: contract (AC-08, PROOF-08, TC-08) + PH-04.
   Suggested fix: name the torn-detection sentence and require it to state the
   size-fresh read boundary and explicit-verify detection; make TC-08 assert it.

7. [useful/minor] cross_artifact_consistency / plan_coverage — `chg-GH-486-contract.yaml#DEC-04` (RFIND-07, `coverage`)
   Gap: the default fence bound is undeclared: DEC-04/AC-06 say "the default
   bound" with no attempt count or retry base, while
   `tests/behaviour/state-concurrency.test.ts` releases the held fence 80 ms
   after the barrier and expects no default-wait refusal; a short default fails
   TC-03.
   Suggested remediation target: contract (DEC-04, AC-06, PH-03-S01).
   Suggested fix: declare the default attempt count and retry base (for example
   the `acquireChangeLock` 8 × 25 ms shape) and align AC-06/TC-03.
