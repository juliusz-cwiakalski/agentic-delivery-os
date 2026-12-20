# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-616
Date: 2026-12-19
Pause Required: no

Reader: pre-code-reader, round 2 (targeted delta re-review, widened to every facet because the delta changes an interface, the scope and three risks). Bundle read at `shape=phased flags=contract, thin-coverage, data, protected-path, irreversible state=pre_code_read revision=15 bundle=sha256:9a46d95590ba3f5ef044fed3cd0d71c5bc32d5eb22dd75aa82fbec67db78b0c8` (`missing: none`; the same `words-per-criterion` warning as round 1, not a finding). Base of the round-1 read: contract revision 5 at commit `2defe055d`.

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

No facet carries a `material` finding. Two new non-material findings were raised in round 2 (commit `c05d2a4dd`): RFIND-09 and RFIND-10, both `useful`, both in the contract, neither blocking.

## Scope of this round
- Delta read: contract revision 5 → 15. Leaf comparison: 90 leaves added, 0 removed, 76 changed (listed in `readiness-iter-2-evidence.txt`). `flags.active`, `goal.docs`, PH-03, the PH-04 and PH-05 paths are unchanged.
- Source delta: none. `git diff --stat 2defe055d..HEAD -- packages tests scripts doc/spec doc/guides .opencode .changeset` is empty; merge base `3d6be51dd` is unchanged. Round-1 reproduction and base-green evidence therefore stand at the same source revision.
- Ticket: unchanged (`updatedAt` 2026-12-19T11:43:32Z, zero comments, four acceptance criteria).
- Gates on revision 15: `lint change` pass (capsule sequence 41, head `ce1ee9103`; the same three `warn` reasons as revision 5 on `paths`, `commands`, `measures`); `preflight` pass (sequence 42, head `4d5a5ff61`; `.ai/local/pm-notes-preflight-r2.log` reads `verdict=pass checks=8 misses=0`, 50 commands at exit 0, `EXIT:0`); `jaiship plan validate GH-616` → `valid`, `full`, `readyForDevelopment=true`; `jaiship review rounds allowed GH-616 --reader pre-code-reader --round 2` → `allowed=yes`.

## Prior findings: verified against revision 15
| Finding | Round-1 gap | What revision 15 does | Status |
|---|---|---|---|
| RFIND-01 (material) | Printed refusal detail built in an undeclared file; no criterion, proof or step covered it | `packages/cli/src/edge.ts` declared in PH-02 paths and PH-02-S05 paths; PH-02-S05 makes `stateBatchDetail` append `maxWaitMs` when present; AC-04, PROOF-04, TC-04, AC-08, PROOF-08, TC-07 assert the printed line and `error.summary`; PROOF-04's `notProven` no longer drops human rendering; DEC-02, API-2, VFACT-06, AC-06 and both notes carry the printed detail | withdrawn (`76ed6f570`) |
| RFIND-02 | "Every `state.lock.busy` refusal" over-claim | goal, scope, API-2, squash message and delivery request narrowed to the central `acquireFence` refusal and its CLI surfaces | withdrawn (`aa27414de`); one residual is RFIND-10 |
| RFIND-03 | Owner gates stated as materialized and signed; deep review unscheduled | Planned tense; deep review scheduled for `review_fix`; `blockers sync` ran | addressed; withdrawal refused five times at a full 30 s wait, so it still reads `raised`; one residual is RFIND-09 |
| RFIND-04 | DEC-04 said `flags.active` empty | DEC-04 records the five confirmed flags and matches the stored header | withdrawn (`94590dd36`) |
| RFIND-05 | Frozen GH-543 sentence kept unconditionally | Nine `GH543_PAGES` keep `GH543_BOUNDARY` byte-identical with an adjacent unasked-caller qualifier; TC-06 pins the qualifier | withdrawn (`02cc10835`) |
| RFIND-06 | Consumer check cited three phases after the contract edit | `cmd-inventory` and the new `cmd-state-contract` cited in PH-02 verify, PH-02-S03 and PH-02-S05 | withdrawn (`290b8a311`) |
| RFIND-07 | Two 30 s production cases | One production cap case, in TC-07; TC-02, PROOF-02 and RSK-05 agree | withdrawn (`28b52a674`) |
| RFIND-08 | `numericField` regex also matches `maxWaitMs` | TC-04 and AC-04 read `bound` directly and `maxWaitMs` as a distinct field | withdrawn (`1cda07af6`) |

Checks behind the table:
- RFIND-01 fix is aimed at the right function. The summary is built once: `packages/cli/src/edge.ts:1274-1283` → `:1371` → `packages/cli/src/production.ts:11067-11072` and `:11157-11162` → `packages/cli/src/commands/step.ts:237-245` (`:771`, `:869`) → `packages/cli/src/index.ts:812-853`. No other builder, no test under `tests/` pins the `; bound …; waited … ms; attempts …` format, and no page under `doc/` states it, so the new behaviour turns nothing red and leaves no stale page. `stateBatchDetail` is a module-private const, so `content-inventory` and export parity stay unchanged as DEC-06 says. A human-mode assertion is implementable in `tests/behaviour/state-fence-wait.test.ts`: the suite already drives `runEntrypoint` with `bufferSink` streams.
- RFIND-05 fix is factually grounded. The ten `goal.docs` pages contain exactly the nine `GH543_PAGES` (`tests/checks/doc-conformance.test.ts:4975-4985`), each carries the frozen sentence once, and `doc/planning/oss-tooling/milestones/m6/commands/state.md` carries none. The GH-543 stale list (`:5002-5010`) names admission-guard and inline-execution wording only, so the qualifier sentence does not collide with it.
- RFIND-06 fix is base-green first-hand: `bun test tests/structure/state-contract.test.ts` → 29 pass, 0 fail at `50dbed9bf`.
- RFIND-07 fix keeps the cap proven: AC-02's "a request above 30000 is clamped to 30000 in the refusal bound" is proven at resolver level by TC-03 and once in production by TC-07 (PROOF-08), cross-cited in PROOF-02's observable.

## Findings
1. [useful|minor] RFIND-09 cross_artifact_consistency (also decision_capture) — `chg-GH-616-contract.yaml`#DEC-04 consequences (103), RSK-02 (364), RSK-04 (366), notes (370, 371); `chg-GH-616-pm-notes.yaml` note on `blockers sync`
   Gap: the contract says the protected-path and irreversible owner gates "are not materialized yet because those paths are not in the diff" and "materialize at dod once … land in the diff"; the PM note says `blockers sync` "wrote no gates". The owner add-on rule (`packages/core/src/domain/change-brief.ts:471-508`) makes the irreversible sign-off applicable whenever the flag is active and met only by a recorded `irreversible` signature, and `blockers sync` (`packages/cli/src/commands/blockers.ts:702-760`) materializes every applicable unmet gate on each run. This change's history shows it: commit `fd2b59536` wrote `owner gate: irreversible requires sign-off` at 17:47:20Z with no `.changeset` path in the diff; commit `ff006b770` answered it about three minutes later with text (`CEO-agent approved under user-delegated autonomous authority`) and no `--flag irreversible`, so no signature event was appended. `jaiship brief change GH-616` still reads `irreversible unmet: a rollback plan, sign-off`, and the next sync re-adds the question for the `dod` and `pr` guards (`packages/core/src/domain/workflow-state.ts:491-492`). The sentences were written at 17:57Z and later, after both commits. Would be material if the PM treated the text answer as the signature or skipped the `dod` sync because the note says no gate is due.
   Suggested remediation target: contract, and the PM note
   Suggested fix: state that the irreversible sign-off is due now, was answered without a signature and stays unmet until `jaiship blockers answer GH-616 <ref> --flag irreversible`; keep the diff-gated wording for the protected-path gate only.

2. [useful|minor] RFIND-10 cross_artifact_consistency — `chg-GH-616-contract.yaml`#DEC-02 (98) against goal.statement (16), scope.in (32), API-2 (38), squash message (13), PH-02-S05 (187)
   Gap: DEC-02 keeps projecting `location.maxWaitMs` into the `state.lock.busy` envelope "falling back to `STATE_FENCE_WAIT_CAP_MS`", while five sentences say path-only `state.lock.busy` refusals are unchanged. Once the central refusal always carries the field, the fallback can fire only for refusals whose location lacks it, which are the path-only ones, and those refuse without waiting (`packages/adapters/src/file/capsule.ts:233-236`, `packages/core/src/state/daemon-lock.ts:100-103`). The `runCli` projection (`packages/cli/src/index.ts:825-853`) would then add `maxWaitMs 30000` to such an envelope, naming a largest askable wait that no ask can use, while `stateBatchDetail` prints the value only when present and PROOF-04's `notProven` (122) excludes exactly those envelopes, so no test would observe the disagreement. Would be material if a proof asserted that path-only envelopes are unchanged or a role read `maxWaitMs` on an immediate refusal as a wait it can ask for.
   Suggested remediation target: contract
   Suggested fix: drop the fallback so the envelope projects `location.maxWaitMs` only when present, or narrow the five sentences to the store locations and add the path-only envelope to PROOF-04.

## Observed, not raised as findings
- AC-04 says "with `maxWaitMs` asserted distinct from bound". TC-04, PROOF-04 and AC-08 read "distinct" as two separate reads, which is the only reading that holds for the TC-07 vector where bound and `maxWaitMs` are both 30000.
- The error-table row for `state.lock.busy` (`packages/core/src/contracts/error-table.ts:476-485`) keeps `retryable: true` and the hint "Wait for the current writer to release the state fence, then acquire and retry." DEC-02 decides that no remediation text changes, and no ticket criterion asks for it.
- DEC-04 attributes the confirmations to "role pm" and "role owner" by citing `change.classified` sequences 10 and 11; neither event payload carries a role, so the attribution rests on the PM note.
- Preflight `typed-block` is `skipped` because the tracker could not be read there; the ticket was read directly and is unchanged.

## Notes for the next reader
- RFIND-03 is addressed by revision 15 in the form it was raised. Its withdrawal was refused five times with `state.lock.busy; bound 30000; waited 30000 ms; attempts 64` while six other lanes wrote on this host, so it still reads `raised`. The PM can withdraw or accept it with `jaiship review finding withdraw GH-616 RFIND-03 --by pre-code-reader` or `jaiship review finding accept GH-616 RFIND-03 --by pm --reason <text> --expires <date>`.
- Open useful findings after this round: RFIND-03, RFIND-09, RFIND-10. None blocks delivery; each must be closed, withdrawn or accepted before `dod`.
- The irreversible sign-off is unmet by the tool's rule. `dod` and `pr` will refuse until `blockers answer GH-616 <ref> --flag irreversible` lands.
- Thirteen of this round's twenty state writes were refused at a full 30 s wait. That refusal states the bound it waited and not that 30000 ms is the largest askable wait, which is the ticket's own case.
