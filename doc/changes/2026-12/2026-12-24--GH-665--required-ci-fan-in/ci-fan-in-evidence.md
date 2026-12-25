# GH-665 required CI fan-in evidence

Branch decision: (b)
Evaluated SHA: a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa
Evaluated branch: feat/GH-665/required-ci-fan-in

Push run: ID 51647807170 — URL https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51647807170 — head SHA a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa
Pull_request run: ID 51652380804 — URL https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51652380804 — head SHA a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa

Post-change retained-baseline head: 44693f2aeb07689a359023bccbbb29cd02b713d9
Post-change retained baseline CI run: Run ID 51656419585 — URL https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51656419585 — Head SHA 44693f2aeb07689a359023bccbbb29cd02b713d9

Both public Actions runs executed the shadow revision (26 baseline jobs plus the shadow `ts-fan-in` job, 27 jobs total) on the same evaluated SHA `a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa`. The runs are red on the missing-changeset precondition, not on a shadow fan-in defect: 24 of 26 mapped execution jobs succeeded, `TS tests` and `TS aggregate check` failed with `missing changeset: 11 release-affecting path(s) changed and no changeset was added` (the release changeset is scheduled for PH-04-S03), and the shadow `TS required CI fan-in` job rejected the SHA after all needs completed, reporting `ts-fan-in: evaluated SHA a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa rejected; failing members: ts-aggregate(failure), ts-test(failure)`.

## Per-operation comparison

| Operation | Shadow fan-in result | Shadow fan-in verdict | TS aggregate check result | TS aggregate check verdict |
| --- | --- | --- | --- | --- |
| lint | succeeded | pass | succeeded | pass |
| format:check | succeeded | pass | succeeded | pass |
| typecheck | succeeded | pass | succeeded | pass |
| changeset-precheck | failure | fail | failure | fail |
| test | failure | fail | not-reached | blocked |
| check:boundaries | succeeded | pass | not-reached | blocked |
| allowlist-tripwire | not-reached | blocked | not-reached | blocked |
| check:memory | succeeded | pass | not-reached | blocked |
| check:forbidden-literals | succeeded | pass | not-reached | blocked |
| new-code-naming | not-reached | blocked | not-reached | blocked |
| check:vocabulary-prose | not-reached | blocked | not-reached | blocked |
| check:namespace-tree | succeeded | pass | not-reached | blocked |
| id-prefix-register | succeeded | pass | not-reached | blocked |
| harness-seat-binding | succeeded | pass | not-reached | blocked |
| prompt-conformance | succeeded | pass | succeeded | pass |
| v1-frontmatter | succeeded | pass | not-reached | blocked |
| help-guide-coverage | succeeded | pass | succeeded | pass |
| contract-schema-examples | succeeded | pass | not-reached | blocked |
| surface-map | not-reached | blocked | not-reached | blocked |
| retired-phase-callers | succeeded | pass | not-reached | blocked |
| exports-parity | not-reached | blocked | not-reached | blocked |
| workspace-entrypoints | succeeded | pass | not-reached | blocked |
| secret-read-boundary | succeeded | pass | not-reached | blocked |
| ambient-globals | succeeded | pass | not-reached | blocked |
| dependency-boundaries | succeeded | pass | not-reached | blocked |
| store-conformance | succeeded | pass | not-reached | blocked |
| fresh-clone-install | succeeded | pass | unique job succeeded | pass |
| plugin-build | succeeded | pass | unique job succeeded | pass |
| plugin-diff-check | succeeded | pass | unique job succeeded | pass |
| doc-distribution | succeeded | pass | unique job succeeded | pass |
| doc-distribution-modes | succeeded | pass | unique job succeeded | pass |
| inception-doc-set | succeeded | pass | unique job succeeded | pass |
| result-tuple | succeeded | pass | unique job succeeded | pass |
| result-tuple-modes | succeeded | pass | unique job succeeded | pass |
| mutation-sandbox | succeeded | pass | unique job succeeded | pass |
| bash-suites | succeeded | pass | unique job succeeded | pass |
| shellcheck | succeeded | pass | unique job succeeded | pass |
| build | succeeded | pass | succeeded | pass |
| exports-discipline | succeeded | pass | unique job succeeded | pass |
| structure-tests | succeeded | pass | unique job succeeded | pass |
| publint | succeeded | pass | unique job succeeded | pass |
| attw | succeeded | pass | unique job succeeded | pass |
| pin-equality | succeeded | pass | unique job succeeded | pass |
| publish-guard | succeeded | pass | unique job succeeded | pass |
| license-audit | succeeded | pass | unique job succeeded | pass |
| vulnerability-gate | succeeded | pass | unique job succeeded | pass |
| commitlint-authority | succeeded | pass | unique job succeeded | pass |
| commitlint | succeeded | pass | unique job succeeded | pass |
| retired-consumer-inventory | succeeded | pass | unique job succeeded | pass |
| wall-clock-suites | succeeded | pass | unique job succeeded | pass |
| pnpm-install | succeeded | pass | succeeded | pass |
| git-fetch-main-tools | succeeded | pass | succeeded | pass |
| git-fetch-corpus-baseline | succeeded | pass | unique job succeeded | pass |
| fresh-clone-checkout | succeeded | pass | unique job succeeded | pass |
| plugin-chmod | succeeded | pass | unique job succeeded | pass |
| install-jq | succeeded | pass | unique job succeeded | pass |
| node-version-record | succeeded | pass | succeeded | pass |
| pnpm-foundation | succeeded | pass | unique job succeeded | pass |
| ignore-rules | succeeded | pass | unique job succeeded | pass |
| manifest-privacy | succeeded | pass | unique job succeeded | pass |
| script-surface | succeeded | pass | unique job succeeded | pass |
| tsconfig-strictness | succeeded | pass | unique job succeeded | pass |
| changesets-group | succeeded | pass | unique job succeeded | pass |
| testkit-exclusion | succeeded | pass | unique job succeeded | pass |
| ci-topology | succeeded | pass | unique job succeeded | pass |
| ci-bindingness | succeeded | pass | unique job succeeded | pass |
| ci-supply-chain | succeeded | pass | unique job succeeded | pass |
| error-table-sync | succeeded | pass | unique job succeeded | pass |
| exit-code-literals | succeeded | pass | unique job succeeded | pass |
| boundary-ci-parity | succeeded | pass | unique job succeeded | pass |
| privacy-literals | succeeded | pass | unique job succeeded | pass |
| retro-render-purity | succeeded | pass | unique job succeeded | pass |
| retro-key-containment | succeeded | pass | unique job succeeded | pass |

### Post-change retained-baseline head 44693f2ae per-operation comparison

Post-change run records the retained baseline 26-job workflow (no `ts-fan-in` job) at head `44693f2aeb07689a359023bccbbb29cd02b713d9`; the only failing jobs are `TS tests` and `TS aggregate check`, both on the missing-changeset precondition.

| Operation | Retained baseline result | Retained baseline verdict | TS aggregate check result | TS aggregate check verdict |
| --- | --- | --- | --- | --- |
| lint | succeeded | pass | succeeded | pass |
| format:check | succeeded | pass | succeeded | pass |
| typecheck | succeeded | pass | succeeded | pass |
| changeset-precheck | failure | fail | failure | fail |
| test | failure | fail | not-reached | blocked |
| check:boundaries | succeeded | pass | not-reached | blocked |
| allowlist-tripwire | not-reached | blocked | not-reached | blocked |
| check:memory | succeeded | pass | not-reached | blocked |
| check:forbidden-literals | succeeded | pass | not-reached | blocked |
| new-code-naming | not-reached | blocked | not-reached | blocked |
| check:vocabulary-prose | not-reached | blocked | not-reached | blocked |
| check:namespace-tree | succeeded | pass | not-reached | blocked |
| id-prefix-register | succeeded | pass | not-reached | blocked |
| harness-seat-binding | succeeded | pass | not-reached | blocked |
| prompt-conformance | succeeded | pass | succeeded | pass |
| v1-frontmatter | succeeded | pass | not-reached | blocked |
| help-guide-coverage | succeeded | pass | succeeded | pass |
| contract-schema-examples | succeeded | pass | not-reached | blocked |
| surface-map | not-reached | blocked | not-reached | blocked |
| retired-phase-callers | succeeded | pass | not-reached | blocked |
| exports-parity | not-reached | blocked | not-reached | blocked |
| workspace-entrypoints | succeeded | pass | not-reached | blocked |
| secret-read-boundary | succeeded | pass | not-reached | blocked |
| ambient-globals | succeeded | pass | not-reached | blocked |
| dependency-boundaries | succeeded | pass | not-reached | blocked |
| store-conformance | succeeded | pass | not-reached | blocked |
| fresh-clone-install | succeeded | pass | unique job succeeded | pass |
| plugin-build | succeeded | pass | unique job succeeded | pass |
| plugin-diff-check | succeeded | pass | unique job succeeded | pass |
| doc-distribution | succeeded | pass | unique job succeeded | pass |
| doc-distribution-modes | succeeded | pass | unique job succeeded | pass |
| inception-doc-set | succeeded | pass | unique job succeeded | pass |
| result-tuple | succeeded | pass | unique job succeeded | pass |
| result-tuple-modes | succeeded | pass | unique job succeeded | pass |
| mutation-sandbox | succeeded | pass | unique job succeeded | pass |
| bash-suites | succeeded | pass | unique job succeeded | pass |
| shellcheck | succeeded | pass | unique job succeeded | pass |
| build | succeeded | pass | succeeded | pass |
| exports-discipline | succeeded | pass | unique job succeeded | pass |
| structure-tests | succeeded | pass | unique job succeeded | pass |
| publint | succeeded | pass | unique job succeeded | pass |
| attw | succeeded | pass | unique job succeeded | pass |
| pin-equality | succeeded | pass | unique job succeeded | pass |
| publish-guard | succeeded | pass | unique job succeeded | pass |
| license-audit | succeeded | pass | unique job succeeded | pass |
| vulnerability-gate | succeeded | pass | unique job succeeded | pass |
| commitlint-authority | succeeded | pass | unique job succeeded | pass |
| commitlint | succeeded | pass | unique job succeeded | pass |
| retired-consumer-inventory | succeeded | pass | unique job succeeded | pass |
| wall-clock-suites | succeeded | pass | unique job succeeded | pass |
| pnpm-install | succeeded | pass | succeeded | pass |
| git-fetch-main-tools | succeeded | pass | succeeded | pass |
| git-fetch-corpus-baseline | succeeded | pass | unique job succeeded | pass |
| fresh-clone-checkout | succeeded | pass | unique job succeeded | pass |
| plugin-chmod | succeeded | pass | unique job succeeded | pass |
| install-jq | succeeded | pass | unique job succeeded | pass |
| node-version-record | succeeded | pass | succeeded | pass |
| pnpm-foundation | succeeded | pass | unique job succeeded | pass |
| ignore-rules | succeeded | pass | unique job succeeded | pass |
| manifest-privacy | succeeded | pass | unique job succeeded | pass |
| script-surface | succeeded | pass | unique job succeeded | pass |
| tsconfig-strictness | succeeded | pass | unique job succeeded | pass |
| changesets-group | succeeded | pass | unique job succeeded | pass |
| testkit-exclusion | succeeded | pass | unique job succeeded | pass |
| ci-topology | succeeded | pass | unique job succeeded | pass |
| ci-bindingness | succeeded | pass | unique job succeeded | pass |
| ci-supply-chain | succeeded | pass | unique job succeeded | pass |
| error-table-sync | succeeded | pass | unique job succeeded | pass |
| exit-code-literals | succeeded | pass | unique job succeeded | pass |
| boundary-ci-parity | succeeded | pass | unique job succeeded | pass |
| privacy-literals | succeeded | pass | unique job succeeded | pass |
| retro-render-purity | succeeded | pass | unique job succeeded | pass |
| retro-key-containment | succeeded | pass | unique job succeeded | pass |

Per-operation rows reflect the executed step where the job log supports it: in both shadow runs `prompt-conformance` and `help-guide-coverage` passed in the `ts-aggregate` pre-step (`prompt-conformance: 19 prompt(s) clean`, `help-guide-coverage: all prompt-required commands covered`), `store-conformance` passed 16/16 in the `ts-test` job before `pnpm test`, `changeset-precheck` failed inside `pnpm check`, and the steps ordered after `changeset-precheck` in `pnpm check` are marked `not-reached`/`blocked`; the `TS aggregate check` and `TS tests` jobs still report failure overall at the job level.

## Branch decision notes

- Equivalence: not demonstrated — the authoritative `TS aggregate check` job completed `lint`, `format:check` and `typecheck`, then aborted at `changeset-precheck` on the missing changeset; 17 local `pnpm check` steps and the `check:boundaries` expansion were not reached by the aggregate.
- Linked runs recorded before switch: yes — both push and pull_request runs at `a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa` completed before any authority switch, and no switch is landed in branch (b).
- Observed run outcomes: push run 51647807170 and pull_request run 51652380804 both failed overall; 24 of 26 mapped execution jobs succeeded; `ts-test` failed on the missing-changeset precondition before running `pnpm test`; `ts-aggregate` failed at `changeset-precheck`; shadow `ts-fan-in` failed closed naming `ts-aggregate(failure), ts-test(failure)` at the evaluated SHA.
- Coverage gap: per-operation equivalence between the shadow fan-in and the authoritative `TS aggregate check` was not demonstrated because the aggregate aborted at the missing-changeset precondition before running the remaining 17 local check steps and `check:boundaries`, and `ts-test` aborted before executing `pnpm test`; the shadow fan-in evaluated all 26 mapped execution jobs and rejected the SHA.
- Reason: the missing release changeset is a PH-04-S03 deliverable, so red same-revision runs cannot demonstrate equivalent coverage; per DEC-03 branch (a) is permitted only on demonstrated equivalent coverage, so branch (b) retains `TS aggregate check` authority, baseline 26-job/19-TS pins, suite-map mirror `TS aggregate check`, and the baseline ci-bindingness posture, with fan-in negative fixtures kept test-only.
- Post-change retained-baseline run: pull_request run 51656419585 at `44693f2aeb07689a359023bccbbb29cd02b713d9` completed with 24 of 26 jobs succeeded; only `TS tests` and `TS aggregate check` failed on the missing-changeset precondition (9 release-affecting paths); TS format check and TS wall-clock latency budgets passed; the head push run 51656411094 was cancelled by the pull_request run under head-keyed concurrency, and the PR base guard run 51656419568 succeeded.
- Post-change duplicate removals: none — retained baseline posture; `BRANCH_A_REPLACEMENTS` removals are not applied in branch (b).

## Timing evidence

The paired public runs below compare two different revisions: the pre-change entry is the shadow 27-job revision push run 51647807170 at shadow evaluated SHA `a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa` (26 baseline jobs plus the shadow `ts-fan-in` job), and the post-change entry is the retained-baseline 26-job pull_request run 51656419585 at head `44693f2aeb07689a359023bccbbb29cd02b713d9`. The pair is not a like-for-like job-count baseline: the pre-change run includes the shadow `ts-fan-in` job, so the timing delta includes that extra shadow job; the post-change run keeps the retained 26-job baseline posture with no shadow fan-in job and no duplicate mapped executions removed under branch decision (b). Both runs are red only on the missing-changeset precondition described above.

Baseline run: Run ID 51647807170 — URL https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51647807170 — Head SHA a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa — shadow 27-job revision (26 baseline jobs plus shadow ts-fan-in)
Post-change run: Run ID 51656419585 — URL https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51656419585 — Head SHA 44693f2aeb07689a359023bccbbb29cd02b713d9 — retained-baseline 26-job revision

### Runner-minutes

- Baseline: 21.9 runner-minutes (shadow 27-job revision, run 51647807170; sum of job durations across 27 jobs; queue 0.1 minutes; run 6.4 minutes)
- Post-change: 21.3 runner-minutes (retained-baseline 26-job revision, run 51656419585; sum of job durations across 26 jobs; queue 0.1 minutes; run 5.9 minutes)

### Elapsed critical path

- Baseline: 6.5 minutes (shadow 27-job revision, run 51647807170; workflow start to finish including queue time; created 2026-12-24T18:54:02Z to completed 2026-12-24T19:00:30Z)
- Post-change: 6.1 minutes (retained-baseline 26-job revision, run 51656419585; workflow start to finish including queue time; created 2026-12-24T19:52:19Z to completed 2026-12-24T19:58:22Z)

Timing derivation: runner-minutes is the sum of each job's `completedAt - startedAt` durations (parallel runners counted separately), queue is workflow creation to first job start, run is first job start to last job completion, and elapsed critical path is workflow start to finish including queue time. The two metrics are intentionally distinct: runner-minutes measures total runner consumption while elapsed critical path measures wall-clock workflow duration. The compared runs differ by one job (shadow 27-job revision versus retained-baseline 26-job revision), so the baseline figures include the shadow `ts-fan-in` job and are not a like-for-like job-count baseline; the post-change figures record the retained 26-job branch (b) posture.
