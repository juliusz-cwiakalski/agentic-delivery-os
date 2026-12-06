# Readiness Review Iteration 4

Verdict: READY
Work Item: GH-427
Date: 2026-12-06
Pause Required: no

Finding counts: critical 0, major 0, minor 0, nit 0.

This fourth pass was taken on the recorded default of published question ref 1
(`chg-GH-427-open-items.yaml`): "approve one fourth remediation and readiness
iteration". No scope changed; TDR-0089 remains `Proposed`; its owner acceptance
is still the GH-427 pull-request review.

All nine iteration-3 findings are genuinely closed, and no new contradiction was
introduced. The two iteration-3 majors are verified mechanically, not just
read: the governing TDR now says one thing about the running-part shape, and the
committed state-root allow rules are load-bearing in TC-01 (removing them turns
the state-root cells red).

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

None blocking.

## Iteration-3 Findings — Closure

1. [major] cross_artifact_consistency / decision_capture — TDR-0089 running-part
   shape. **Closed** at `36ed2048c`. The record now says the shape is "assumed
   from the observed 2.3.2 store DDL and confirmed by the scheduled manual
   reference-host read, not verified behaviour on any generation until that read
   records it" in the summary, Evidence rows (ASSURANCE/ASSUMPTION), the
   Assumptions paragraph, D4, Negative Outcomes, revisit trigger 6, and the
   `doc/decisions/00-index.md` row. `grep` for "verified on installed 2.3.2" and
   "minimum verified" returns zero hits. Contract DEC-02/OQ-02/RSK-04/PROOF-02
   match the same statement.

2. [major] test_traceability / cross_artifact_consistency — TC-01 state-root
   evaluation. **Closed** at `38815432d`. `isExternal` no longer exempts the
   state root; an external path is evaluated against the committed
   `external_directory` rules first, and a state-root read/edit is then
   evaluated against the committed action rule. Verified the allow rules are
   load-bearing, not merely the deny:
   - base (no block): 8 pass / 21 fail;
   - full D1 block in a throwaway copy: 29 pass / 0 fail;
   - block with no `external_directory` state-root allow: exactly 6 cells red
     (state-root read, state-root glob/grep, state-root edit, state-root list,
     state-root shell working directory, per-seat state-root edit outcome);
   - block with no committed `read` state-root allow: exactly 1 cell red
     (state-root read).
   The state-root glob/grep/list cells reach the tool action only after the
   committed external gate allows; omitting the allow rules denies them.

3. [minor] TDR-0089 D3 dead cross-reference. **Closed** — D3 now states the
   corrected result only ("the unanalyzable command is refused, and the declared
   residual is the narrower class below"); the "still call ... that wording is
   stale" sentence is gone.

4. [minor] TDR-0089 C-1 omitting `list`. **Closed** — C-1's statement and its
   verification parenthetical both name `read`, `glob`, `grep`, `list`, `edit`.

5. [minor] VFACT-14 omitting `list`. **Closed** — the observed text names "read,
   edit, glob, grep and list".

6. [minor] PROOF-02 wording the store shape as a declared residual. **Closed** —
   `notProven` now says the shape is "an assumption taken from the observed store
   DDL on installed 2.3.2 and confirmed by the scheduled manual read
   (PH-04-S02), not verified behaviour on every generation".

7. [minor] PROOF-01 attributing the unanalyzable refusal to the manual check.
   **Closed** — `notProven` credits TC-01 with the unanalyzable-shell refusal as
   data and credits the manual check only with the live arms it exercises
   (external `glob`/`grep`, `list`, shell `find`).

8. [minor] TC-01 shell state-root comment mis-citing the residual. **Closed** —
   the comment now says the shell file mutation is "not the declared residual,
   which is narrower: a shell command whose external path the scanner does not
   infer, or a nested interpreter it does not descend", and cites the residual
   definition rather than mislabelling the case.

9. [minor] plan_doc_update_coverage — PH-04-S01 stale counts. **Closed** —
   PH-04-S01 names all three current stale strings and their replacements, and the
   current docs still carry exactly those strings: `feature-config-layer.md:384`
   "All ten keys are policy-as-data", `:514` "declares seven keys", and
   `engine-first-operations.md:547` "Seven limits are stated". It also names the
   defaults paragraph, the `Lane branch` definition row, and the operator note's
   two new limits (state-root default-only allow, tool-call bound), giving the
   arithmetically correct nine.

No finding is persistent.

## Cross-Artifact Checks Performed

- **AC-01 / PROOF-01 / TC-01 / DEC-01** agree on the contained class
  (`read`, `glob`, `grep`, `list`, `edit`), the shell working-directory and
  scanner-inferred arms, the four-seat state-root edit override, and the
  unanalyzable-refused / narrower-residual distinction. TC-01's case string,
  its 29 cases, and PROOF-01's predicate now describe the same test.
- **AC-02 / PROOF-02 / TC-02** agree: over-bound -> terminal `timed-out` with
  `max-restarts`, one terminate, no restart ordinal, `detail.commandLine` and
  summary carrying the command; under-bound/long-session continue; unanswered
  read discloses `tool-call-bound:<reason>` with the bound absent. TC-02 runs
  9 cases, 5 pass / 4 fail on the base (authored-red as declared).
- **AC-03 / PROOF-03 / PH-04-S02** agree on the scratch-worktree manual check:
  external `glob`/`grep`, external `list`, external shell `find`; refusal names
  the directory; observed mechanisms recorded in pm-notes and the PR body.
- **AC-04 / PROOF-04 / TC-03** and **AC-05 / PROOF-05 / TC-04** remain coherent;
  TC-03/TC-04 are honestly `expectedOnBase: unknown` because they are added in
  PH-02/PH-03.
- **Verify sets**: every gate named in the four phases
  (`ts-typecheck`, `ts-lint`, `ts-format`, `ts-publish-guard`,
  `verify-claude-build`, `ts-invariants`, `doc-distribution-guard`,
  `ts-aggregate`) exists in `scripts/checks/ci-topology.ts`; `preflight` reports
  25 gates checked and 0 gate misses.
- **Plan coverage**: PH-01 -> AC-01; PH-02 -> AC-04; PH-03 -> AC-02/AC-05;
  PH-04 -> AC-01..AC-05 (docs + manual check). Code areas and doc paths are
  explicit per phase.
- **Decision capture**: TDR-0089 is the governing record, `status: Proposed`,
  mirrored in `doc/decisions/00-index.md`; DEC-05 states owner acceptance at the
  pull request and that no delivery commit moves its status.

## Mechanical Evidence (HEAD `945fd4cc3`)

- `plan validate GH-427`: `verdict=valid`, `artifact=yaml:chg-GH-427-contract.yaml`,
  `tier=full`, `readyForDevelopment=true`.
- `lint change GH-427`: `verdict=pass`, 0 findings (two advisory warnings on
  `paths` and `measures` only).
- `preflight GH-427`: `verdict=pass`, 7 checks, 0 misses (`typed-block` skipped:
  tracker unreadable, as expected).
- `bun test tests/checks/harness-lane-containment.test.ts`: 8 pass / 21 fail on
  the base (authored-red); 29/29 with the intended D1 block in a throwaway copy.
- `bun test tests/behaviour/dispatch-tool-call-bound.test.ts`: 5 pass / 4 fail on
  the base (authored-red).
- Artifact phases re-completed after the final revisions: specification
  21:58:00Z, test_planning 21:58:58Z, delivery_planning 21:59:49Z.

## Non-Blocking Observations

- `chg-GH-427-pm-notes.yaml`'s escalation note says "the four remaining
  precision minors"; the remediation actually closed seven iteration-3 minors.
  This is ledger prose only, with no contract/TDR/test impact; the artifact
  substance is consistent. No action required for readiness.

The Definition of Ready gate is satisfied. Delivery may start from the current
contract revision 35 with TDR-0089 still Proposed until owner acceptance at the
GH-427 pull request.
