# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-576
Date: 2026-12-16
Pause Required: no

Read at contract revision 3 (bundle sha256:67db13badffe59ac80fc35fb8d466a49594868eddcecd98dabc6bb22eaa31d16), state
`pre_code_read`, shape `phased`, flags `first-of-a-kind, thin-coverage, contract, irreversible`, base 8ad9f4b3b
(`origin/main-tools`). Reader: readiness-reviewer. Prior readiness records: none (`review finding list` → 0).

## Facet Summary

- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

`FAIL` marks a facet that carries a material finding. Two root causes are material and each is listed once below
under its primary facet; the facet it also touches is named in its line. Every other facet carries `useful` findings
only and therefore passes.

## Findings

1. material / major — spec_completeness (also cross_artifact_consistency, test_traceability) —
   contract#DEC-01, DEC-04, AC-04, AC-05, PROOF-04, PROOF-05, work/PH-01-S02 — **RFIND-01 (design)**
   Gap: the rule rests on the premise that every path `git diff --name-only --diff-filter=U` lists after a failed
   merge carries parseable two-sided conflict markers. This clone's common git config sets `rerere.enabled=true`
   (shared by every lane worktree; 693 cached resolutions), and `git commit --no-edit` records each resolution.
   Reproduced over the real document at the ticket's own shape: the second occurrence of the conflict exits 1 with
   the path unmerged and 0 marker lines (rerere applied the recorded resolution); a modify/delete conflict lists a
   marker-less file; `merge.conflictStyle=diff3` adds `|||||||` sections (evidence: `.local/reproduction-r1.md`).
   DEC-01's "every hunk" is vacuous on a file with no hunk, no merge input is independent of rerere or conflict
   style, and no proof vector covers these states (the fixtures neutralize user and system config). After the first
   rule-resolution of a shape, every later identical conflict either stays `conflicted` (ticket criterion 1 unmet
   while every gate is green) or commits rerere's unvalidated postimage as a resolution.
   Suggested remediation target: contract
   Suggested fix: require at least one recognized hunk per conflicted file and fail closed otherwise; make the typed
   merge's input configuration-independent (fixed-argv `-c rerere.enabled=false` plus an explicit conflict style for
   the invocation, or resolve from index stages `:1/:2/:3`); add real-git vectors for a rerere replay with a
   pre-recorded resolution, a marker-less modify/delete path and the diff3 style.

2. material / major — plan_code_area_coverage (also cross_artifact_consistency: VFACT-11) —
   contract#work/PH-01-S01, VFACT-11 — **RFIND-02 (contract)**
   Gap: PH-01-S01 adds exported type aliases `DispatchLaneSyncResolvedLine` and `DispatchLaneSyncResolution` to
   `packages/core/src/contracts/dispatch.ts` and re-exports them through `contracts/index.ts`; the fail-closed v1
   contract inventory (`tests/structure/port-contract-inventory.test.ts` over
   `tests/fixtures/ports/v1-contract-inventory.json`) reports four `unexpected export` divergences for exactly that
   edit (reproduced with the suite's own collector and comparator; the suite is 16 pass on base). Neither the fixture
   nor the suite is a declared path or a cited verify command, VFACT-11 says type-only additions need no inventory
   change, and no local aggregate is cited, so every per-suite verify stays green while `ts-aggregate` (`pnpm check`)
   goes red at PH-04-S02 and phase 9.
   Suggested remediation target: contract
   Suggested fix: declare `tests/fixtures/ports/v1-contract-inventory.json` under PH-01-S01 (or fold the shape into
   existing types without new named exports), cite `bun test tests/structure/port-contract-inventory.test.ts` as
   PH-01-S01's verify, and correct VFACT-11.

3. useful / minor — ac_quality — contract#AC-02, AC-06, PROOF-02, PH-01-S03 — **RFIND-03 (contract)**
   Gap: AC-02 vector 3 (equal dates on both sides) is unreachable by PROOF-02's observable: an identical change on
   both sides auto-merges (reproduced: one hunk, `related_changes` only) and `syncMerge` refuses a pre-built
   conflicted tree; the zero-fit record form (`resolved: []` with `resolvedTotal`) is undefined.
   Suggested remediation target: contract. Suggested fix: replace the vector with the reachable fact and state the
   zero-fit form.

4. useful / minor — decision_capture — contract#DEC-03, DEC-06, OQ-01, OQ-02 — **RFIND-04 (design)**
   Gap: the disposition toward the closed `MERGE_GIT_OPERATIONS` union (its stated rule, its two exact pins) and
   toward TDR-0080 D5-D7 (amended in place by GH-549's precedent) is not recorded; OQ-01 and OQ-02 stay open while
   DEC-01 and DEC-04 decide the same.
   Suggested remediation target: contract. Suggested fix: record one decision covering the union membership and the
   TDR-0080 disposition, and close both open questions.

5. useful / minor — ac_quality — work/PH-01-S02 (`packages/adapters/src/git/merge.ts#syncMerge`) — **RFIND-05 (design)**
   Gap: a non-zero `git commit --no-edit` after files are written and staged falls under "any failed condition ...
   conflicted" with no `failed` code named; reading every conflicted file has no byte cap; the rewrite's byte
   fidelity is unstated.
   Suggested remediation target: contract. Suggested fix: name the arm and code for a commit failure after the abort,
   cap or refuse oversized and unreadable conflicted files, state that only the two hunk lines' bytes change.

6. useful / minor — plan_doc_update_coverage — contract#goal.docs, work/PH-03 — **RFIND-06 (contract)**
   Gap: `doc/overview/glossary.md:596` (the record row enumerates the record's members) and
   `doc/quality/test-specs/test-spec-dispatch-engine.md:175-178` (what each sync suite proves) state what this change
   alters and are not listed.
   Suggested remediation target: contract. Suggested fix: add both documents to the docs list and PH-03.

7. useful / minor — test_traceability — contract#PROOF-01, PROOF-03, PROOF-06 — **RFIND-07 (contract)**
   Gap: the real-git proof drives the seam only and the use-case proof injects the merge port, so no proof drives
   `runLaneSync` over the real seam with two fixture branches (the composition passes the outcome through
   unreshaped today, `packages/cli/src/production.ts:9581`).
   Suggested remediation target: contract. Suggested fix: add one real-git case through `runLaneSync`, or state the
   composition fact in PROOF-01's `notProven`.

8. useful / minor — process (outside the change's scope, recorded once) — `doc/overview/glossary.md:596` —
   **RFIND-08 (process)**
   Gap: the row says the record is "at most 512 UTF-8 bytes"; the code and the spec say 1024.
   Suggested remediation target: pm. Suggested fix: file a ticket, or correct the row in PH-03 while adding the new
   members.

## What reproduction established

- Ticket: three criteria, the in-scope file and the conflict outcome it reports, the out-of-scope and not-to-do
  lists, the context map (including `doc/guides/engine-first-operations.md`), the observability and compatibility
  requirements are each addressed by AC-01 to AC-08 and the five non-goals.
- The reported conflict reproduces over the real document as two one-line hunks with the list line indented under
  `links:`; 88 documents under doc/spec and doc/guides carry both lines at a line distance of 4 to 6, none adjacent,
  and no block-style list exists, so DEC-04's one-line-hunk rule matches the repository's layout.
- The evidence-only numbers hold in order of magnitude (89 of 114 documents carry `last_updated`; 30 of the last 40
  landings touch the line today against 27 at writing time).
- Not established: CI `ts-aggregate` (no push), the hub-document counts, the behavior of the unwritten code.

## Decision routing

- `change`: the marker-less conflicted-path rule, the merge-input isolation and the union/TDR-0080 disposition are
  contract decisions; none needs an owner decision (the merge stays `--no-ff` and two-parent, so the ticket's
  not-to-do list holds).
- `needs_human_input`: none.

## Round

Round 1 raised 2 material and 6 non-material findings (`review finding add-batch`, commit
4bd620f1dde0f082d648291ca714c20947dbfbd0). The verdict is fail. Round 2 is earned and must be requested with
`jaiship review rounds allowed GH-576 --reader pre-code-reader --round 2` once the contract is revised.

Next: `jaiship workflow reopen GH-576 contract --reason RFIND-01` (RFIND-02 shares the remediation pass).
