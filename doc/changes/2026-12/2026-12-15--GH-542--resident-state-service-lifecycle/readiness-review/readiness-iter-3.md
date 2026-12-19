# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-542
Date: 2026-12-15
Pause Required: no
Reader: pre-code-reader (round 3, the ceiling round; admitted by the recorded PM ceiling raise, capsule event 95, read with `--goal-changed`)
Contract: chg-GH-542-contract.yaml revision 17, bundle sha256:8aab2de1…eb214 (state read as `pre_code_read` via `workflow status`)
Governing record: doc/decisions/TDR-0095 (Proposed, `decision_date` null; revised at commit `8791a47e7` lineage: D-1.2 readiness and fail-closed remedy, D-2.4/D-2.5 extent-named backup, D-3 and D-4 updated)
Plan source: `jaiship plan validate` was valid at revision 6; revision 17 carries a passing lint and preflight (capsule events 87 and 88: 7 checks, 0 misses)

Scope of this round: the delta from revision 6 (round 2) to revision 17 — commits `77987f69f` through `e70f22a1f` — plus the
TDR-0095 revision and its index/register rows. The delta changes the readiness predicate, the backup rule and the owner-gate
placement, so the lifecycle, verdict and plan facets were re-read in full on the delta; the other facets were checked only
where the delta touches them. No code exists yet (branch diff since the round-2 verdict: contract, open-items, pm-notes,
events, readiness-iter-2, TDR-0095, 00-index.md, 00-register.md).

No pause is required: no material finding stands. The five notes below are contract-text and plan-path refinements that
the contract-author and the coder can make without a further reader round.

## Round-2 findings: verified against revision 17

| Finding | Status | What revision 17 does | Evidence read or run |
|---|---|---|---|
| RFIND-12 | Confirmed fixed | Readiness = live lock with matching buildId AND the service answering a status probe over its socket, plus verdict `migrated` when the store read not-migrated before spawn; a post-spawn migration failure fails ensure and daemon start, releases the lock and names the remedy; slow and failing first-migration vectors in AC-01, PROOF-01, TC-01, AC-07, PH-02-S02/S03 | goal, criteria, DEC-01, API-1, proofs; TDR-0095 D-1.2 ("a lock alone is not readiness") |
| RFIND-13 | Confirmed fixed | Backups named by extent: `<stateDirectory>/migration-backup.<encoded workspace>.<sourceDigest>.jsonl`; identical bytes reused, a corrupt or foreign same-path file refused untouched with file, expected byte count, digest and the remedy "move it aside then state service migrate"; post-split, interrupted-then-appended and restored-store states each take their own backup, so migrate repairs every reachable not-migrated state; combined vectors in AC-04, PROOF-05, TC-05, AC-07 | DEC-03, API-2, PH-03; TDR-0095 C-8, D-2.4, D-2.5 and alternatives B4/B5; `sourceDigest` is filename-safe (the split already names `pre-split.<digest>.jsonl`, `split.ts:219-220`) |
| RFIND-14 | Confirmed fixed; one residual file (RFIND-18) | PH-04 declares the nine round-2 tests, the two `MOUNTED_FAMILIES` fixtures and fifteen further family-count pin tests; cmd-parity and cmd-baseline run them; PROOF-11 and TC-10 extended to the 42-family set | 71 declared paths, only the three edit-add files absent on base; 39 command-vector files all exist; the 21 remaining undeclared consumers compare by set equality and do not pin the count or tail |
| RFIND-15 | Confirmed fixed | No coder step needs owner-only evidence: PH-06-S05 runs `cmd-postinstall` (`bun test` over five existing suites) and cites it as its verify; the host verification is typed as question 1, re-published for `ceo`, and answered by the CEO as a delegated PR-gate action with restore-on-failure | PH-06-S05, OQ-08, DEC-04, VFACT-23; `git log -p` on `chg-GH-542-open-items.yaml`; answer commits `4ef6c64c2`, `289055653` |
| RFIND-16 | Confirmed fixed | TDR-0095 no longer defers the doctor mount, numbers the open questions OQ-02 to OQ-08, moves the fail-closed rule into D-1.2 and records the round-2 amendments | TDR-0095 lines 126-130, 430, 499-500; front matter still `Proposed` with `decision_date: null` |
| RFIND-17 | Confirmed fixed | The verdict read is stated as bounded in kind (one composed-source verification to the recorded extent plus at most one backup hash, read-only) in DEC-02, API-3, API-4, AC-03, PROOF-03/04; `doc/spec/nonfunctional.md` joins goal.docs and PH-05; the doctor read-budget sentences are reconciled | goal.docs (14 paths), PH-05-S02; no check test pins those sentences (grep) |

All six are `resolved` in the typed record and none is re-raised. RFIND-14's residual is carried by RFIND-18.

## Reproduction (what was established this round, and what was not)

Established:

- `jaiship workflow status GH-542` → `state: pre_code_read`. `review rounds allowed --round 3` answers `allowed=no` without the
  flag and `allowed=yes` with `--goal-changed` (the ceiling raise is capsule event 95).
- Sections read through `context get` at revision 17 and diffed against the round-2 rendering: 300 lines replaced, 557 added,
  read in full. TDR-0095 diff since the round-2 verdict read in full (104 insertions, 59 deletions).
- The owner-gate history: question 1 was published for `owner` (`a68591f51`), answered (`4ef6c64c2`), re-published for `ceo`
  (`8791a47e7`), answered (`289055653`); the file is at revision 4 with `questions: []` and `blockers list --json` returns no
  item. Both answers record the CEO's acceptance of the pre-merge host verification.
- `scripts/checks/help-guide-coverage.ts:146-150` emits "inventory names a non-prompt-required command" only for a command
  outside `PROMPT_REQUIRED_COMMANDS`; `tests/checks/provider-coverage-mount.test.ts:164-175` depends on `doctor` being outside it.
- `.opencode/agents/coder.md:211`: the coder refuses an edit outside declared paths and reconciles with the bounded
  `jaiship contract path-sync --role coder`.
- The twelve delivered `state.*` identities in `packages/core/src/contracts/error-table.ts`; `state verify` and
  `state salvage` exist (`jaiship state --help`).
- `bun test` over eleven doc/decision check suites on the current head (213 tests, 1390 expects) → all pass with the revised
  TDR-0095 and its index and register rows.

Not checked, and so not assumed:

- No host command was run (`state service status`, `install status`, `doctor`, `systemctl`): outside the allowlist and the
  PR-gate owner gate's to run. First-start migration duration and one status read's cost on the real store remain unmeasured;
  the PR-gate host verification is where they are confirmed.
- Whether the CEO's pre-merge host verification is performed is not trackable from the repository (RFIND-19).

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

Every facet carries at most a `useful` or `cosmetic` note. test_traceability: AC-01..07 ↔ PROOF-01..11 ↔ TC-01..10, each
criterion with a merge-required proof. decision_capture: the lifecycle, readiness and backup rules are decided in TDR-0095
and cited by DEC-01, DEC-03 and DEC-05; the host verification's owner is recorded in two typed answers.
plan_doc_update_coverage: goal.docs names fourteen documentation paths including `doc/spec/nonfunctional.md`.
dod_defined: AC-05 plus the proofs.

## Findings

Recorded through `jaiship review finding add-batch` in one commit, `2b10174e5` (RFIND-18..22). None is material.

1. [useful|minor] plan_coverage, plan_code_area_coverage — RFIND-18 (contract) — contract API-5, PROOF-11, TC-10, PH-04-S03
   Gap: `tests/checks/provider-coverage-mount.test.ts:164-175` uses `doctor` as an unmounted family in a coverage mutant; after
   the mount it can no longer produce the expected failure and goes red. Undeclared, and in neither cmd-parity nor
   cmd-baseline, so PH-04 stays green and the failure first appears at PH-06-S04's aggregate gate.
   Why not material: the coder's bounded `contract path-sync` adds the path without a PM or human round.
   Suggested remediation target: contract — declare the file in PH-04, add it to cmd-parity and cmd-baseline, swap the example
   for a family that stays unshipped.

2. [useful|minor] cross_artifact_consistency — RFIND-19 (fact) — contract VFACT-23, DEC-04, OQ-08, AC-06
   Gap: The contract describes the host-verification owner gate as present in `chg-GH-542-open-items.yaml`; the question is
   answered and closed (revision 4, `questions: []`), so the CEO's pre-merge action is tracked only by its answer commits.
   Suggested remediation target: contract — cite the answered question by its commits; PM: keep the action visible at the PR
   gate (an open ceo-owned gate or a pm-notes entry) until the host evidence is recorded.

3. [useful|minor] ac_quality — RFIND-20 (contract) — contract AC-04, API-2, DEC-03, NG-01
   Gap: The corrupt-or-foreign-backup refusal names no failure identity; none of the twelve delivered `state.*` identities
   describes that case, and NG-01 forbids a new row. The acceptance author writes the expected code first.
   Suggested remediation target: contract — name the identity and state that its retryable class and hint fit a
   non-retryable refusal.

4. [useful|minor] ac_quality — RFIND-21 (environment) — contract AC-01, API-1, DEC-01
   Gap: The 5,000 ms readiness wait is wall-clock while the status read computes the verdict on every poll; and a same-build
   service that is live but never answers is neither replaced nor signalled, and the named remedies omit `state service stop`.
   Suggested remediation target: contract — state what one readiness poll reads for an empty or migrated store, and add the
   stop remedy for that case.

5. [cosmetic|nit] ac_quality — RFIND-22 (format) — contract API-3, AC-01, AC-04
   Gap: A missing sentence break in API-3; "empty" and "not-migrated" classes overlap for an empty store in AC-01; AC-04 packs
   about fifteen vectors (267 words per criterion).
   Suggested remediation target: contract.

## Checks that passed on the delta

- Ticket fidelity: all three scope items and AC-01..05 of the ticket are carried; the doctor clause is delivered on the
  product surface; readiness now means the service is reachable, so ticket AC-01's "running: true" is not reported early.
- Security and data acceptance first: PH-01 (acceptance-author, `dependsOn: []`) covers slow and failing first migrations,
  the combined backup-collision vectors with repair, the relative extent-named path, and the production-mounted doctor.
- Phase ownership and boundaries: PH-05 edits only documentation and reads TDR-0095 and its index and register; PH-06's coder
  step carries only in-repo evidence with a matching verify; no owner-only evidence remains in a coder step.
- Pin ordering: PH-05 keeps the current-truth pin green; only PH-06 narrows it; the decision-record test asserts wording that
  TDR-0095 now carries.
- Changeset and gate ordering unchanged; `cmd-postinstall` is an allowlisted `bun test` over five existing suites.
- All eight flags confirmed; owner gates for the four owner flags remain for the PM to materialize before completion.

## Next

Delivery may start: `jaiship workflow next GH-542` (run by the PM, not as a status read). The five notes stay open in the typed
record for the contract-author (RFIND-18, 19, 20, 22), the coder (RFIND-21) and the PM (RFIND-19's PR-gate tracking).
