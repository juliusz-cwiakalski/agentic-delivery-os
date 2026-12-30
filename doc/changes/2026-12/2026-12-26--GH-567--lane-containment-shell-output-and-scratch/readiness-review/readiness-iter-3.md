# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-567
Date: 2026-12-27
Pause Required: no

Reader: readiness-reviewer (pre-code-reader), round 3 (targeted delta re-review), contract revision 16, state `pre_code_read`.
Bundle: `sha256:97fc9660907eab829b7ceeddfba67eb6a00a210a2eeb89d7645fba12ccbe2d88`, 95 lines, 38591 B, 244 words per criterion (warning).
Bundle `ticket` section missing (tracker read not supplied); ticket re-read with `gh issue view 567`: OPEN, body unchanged (done-when
"The refusal message names the allowed location." still stands), two comments, the second (2026-12-26T23:57:19Z) recording the de-scope
and the widening "pending human owner review at PR".
`jaiship plan validate GH-567` → valid, tier full, readyForDevelopment true.

## Round gate

- `jaiship review rounds allowed GH-567 --reader pre-code-reader --round 3` → `allowed=no`: "the third round of a large change needs
  the goal or a decision to have changed in between".
- The delta establishes that condition: `goal.statement` and the `choice` of DEC-01, DEC-03, DEC-04 and DEC-05 differ between revision 14
  (the revision round 2 read, blob `32c18fa2c8a23179`, identical to the reviewed `afa6af3f5` blob) and revision 16.
- Re-asked with that declaration: `… --round 3 --goal-changed` → `allowed=yes`, "round 3 is earned by a material finding",
  `material_findings=1` (RFIND-10), `large=yes`, `ceiling=3`. Both calls are reads; HEAD stayed `347fe00a3`.

## Scope of the re-review

Delta: contract commits `017c8ec79` (revision 15: goal, work) and `5100b3d42` (revision 16: criteria, facts, decisions, proofs, flags).
Field-by-field comparison of the two blobs: 638 → 639 leaves, 62 changed, 1 added (`DEC-03.consequences[3]`), none removed.
`work.commands`, `work.impactAnswers`, phase ids, executors, dependencies and paths are byte-equal to revision 14; only the text of
PH-01-S02, PH-03 goal/S01 and PH-04 goal/S01 moved. No source or doc drift from the merge base `fe0e6308a` outside `doc/changes/`.
Facets the delta does not touch inherit round 2.

Evidence reused at identical bytes: the HEAD contract blob equals the `5100b3d42` blob, the head of the author's `lint change`
(events seq 69: nine gates pass; `paths`, `commands`, `measures` carry warnings) and `preflight` (seq 70: pass, `typed-block` skipped).
The `measures` warning is the words-per-criterion guide (244 against 40, `lint-change.ts:1107-1118`); `commands` is the missing CI
mirror. Neither was re-run, because a lint run lands a `verify` event and this seat writes through the `review` family only.

## Verification of the delta against the round-2 findings

| Item | Result | Evidence |
|---|---|---|
| 1. RFIND-10 overclaim | Resolved | Phrase counts over the contract text, revision 14 → 16: "owner accept"/"owner-accepted" 39 → 0; "user-delegated autonomous owner authority" and "owner authority" 13 → 0; "signed owner gate" 5 → 0. Every location RFIND-10 named is in the changed set (DEC-01, DEC-03, DEC-05, OQ-01, OQ-02, OQ-04, NG-02, AC-06, AC-09, PROOF-06, PROOF-08, PROOF-12, TC-06, TC-08, TC-10, PH-03-S01, PH-04-S01, delivery request, squash message). |
| 1a. TDR-0089 and index wording | Consistent with the record's governance | TDR-0089 is `status: Proposed`, `decision_date: null`, `last_updated: 2026-12-15` and its governance reads "human acceptance at the … pull-request review; AI does not accept this R2 record". Revision 16 says it "remains status Proposed" and the amendment and index row are "proposed for human owner review at the GH-567 pull request (not accepted now)", and adds DEC-03 consequence 3 to that effect. The GH-528 precedent on the record is "the owner reviews the amendment at the GH-528 pull request". |
| 1b. Deciding principal | Recorded | pm-notes note 3 (2026-12-27): "Deciding principal recorded: the user/operator delegated autonomous delivery in this session on 2026-12-27; the answer to typed question #1 was made by this lane under that delegation, not a separate human owner signature; human owner reviews de-scope and amendment at GH-567 PR." DEC-01, DEC-03, OQ-01, OQ-02 and OQ-04 cite "recorded in pm-notes". |
| 1c. Ticket record | Present | `gh issue view 567 --json comments`: second comment 2026-12-26T23:57:19Z, "Decision recorded during GH-567 pre-code review (pending human owner review at PR)". Body left unamended; DEC-03 and OQ-02 say so. |
| 2. RFIND-11 unstable counts | Resolved | Exact counts (115 directories, 29,626, 26,700, 20,447) 30 → 3, all inside the date-stamped VFACT-11 (`statement`, `check.observed`); "zero non-" 9 → 0. API-01, API-04, AC-06, PROOF-06, PROOF-08, TC-06, TC-08 and PH-04-S01 now say "counts vary", "non-`sh_*.out` files can exist" and "do not pin unstable exact counts". |
| 3. RFIND-12 amendment date | Resolved | `last_updated 2026-12-26` pins 13 → 0 in AC, API, DEC, PROOF, TC and step text; 25 mentions of `2026-12-27`; the three remaining `2026-12-26` strings are observation dates in VFACT-01, VFACT-08 and VFACT-11. |

Structural checks on the revision: criteria → proof join complete (AC-01..09 each carry a proof; lint `proof-join` pass). Verify sets
unchanged: `cmd-consumer-check` (16 suites) and `cmd-release-check` read no PH-04 document, so the pins PH-03 commits are first evaluated
by PH-04's `cmd-docs`. Every cited command is a `bun test`, `pnpm typecheck` or `pnpm check:boundaries` vector admitted by the command policy.

## Reproduction this round

| # | Claim | Command / read | Observed |
|---|-------|----------------|----------|
| R1 | Round 3 is earned | `review rounds allowed` twice (see Round gate) | `no` plain, `yes` with the goal-changed declaration. |
| R2 | VFACT-11's one remaining count | `find <session dir> -maxdepth 1 -type f -newermt '2026-12-20' ! -newermt '2026-12-27'` | 26,990 files dated 2026-12-20..26 (recorded: 26,700 at the 2026-12-26 observation; 20,737 on 12-26 against 20,447). Consistent with the fact's own "counts vary"; the count sits under a 2026-12-27 lead-in but is past tense and dated in `check.observed`. 3 non-`sh_*.out` files directly under `shell/`, the three `gh566-*.log`. |
| R3 | What the irreversible add-on is | `jaiship brief change GH-567` | `irreversible  unmet: a rollback plan`; `open items: none`. DEC-05's "discharged by DEC-04's rollback plan and the five-package changeset body" names the add-on the tool tracks. |
| R4 | Base drift since the verified base | `git rev-list --count fe0e6308a..c97977883`, `git diff --name-only` over the change's declared paths | One commit (GH-686). It touches two files this change edits: `tests/checks/doc-conformance.test.ts` (hunks at lines 10297–12938, not the end of the 21,087-line file) and `doc/guides/engine-first-operations.md`. No TDR-0089, date or GH-528 token moved, so the contract's facts hold at the new tip. Merge base resolves here (`fe0e6308a`). |
| R5 | Can the pinned prose land | grep of `tests/checks` and `scripts/checks` for readers of AGENTS.md, then the assertion lists of the two that constrain its prose | Fourteen files read AGENTS.md. The only prose constraints on it are the narrow no-search list in `seat-prompts-name-state.test.ts` (`FORBIDDEN_OUTSIDE_SEARCH`, lines 56-62) and the retired-noun scan in `scripts/checks/vocabulary-prose.ts` (`project`, tool-meaning "the product"). Neither forbids the wording TC-10 requires. See finding 1. RFIND-13's non-material reason names seven of the fourteen readers as if they were all; the count is fourteen and the conclusion stands. |

Not established: that the in-session delegation took place (it is the lane PM's account, now recorded in pm-notes and on the ticket, and
open to the owner at the pull request); how the shell-output directory name derives.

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

1. [useful|minor] system_spec_consistency, ac_quality — contract AC-06, AC-09, TC-06, TC-08, TC-10, PROOF-06, PROOF-08, PROOF-12, PH-03-S01, PH-04 goal, PH-04-S01 (RFIND-13)
   Gap: the RFIND-10 fix over-reaches in placement. The decision's provenance and pending status — "delegated de-scope decision made 2026-12-27 under delegated autonomous delivery authority (typed question #1) by this lane and subject to human owner review at the GH-567 pull request" — is routed into AGENTS.md, three feature pages, two guides and the m6 context reference, and TC-10 pins it in each. That is change history plus a pre-merge status: stale once the PR merges, against the doc-syncer rule at `.opencode/agents/doc-syncer.md:120` ("current-truth docs state what IS, not what changed") and the current-state rule AGENTS.md sets for prompts. The current-truth precedent is a pointer (`feature-harness-adapters.md:83`, "TDR-0089 C-1, amended by GH-528 DEC-06"). The clause repeats 41 to 58 times; criteria average 244 words against the lint guide of 40, AC-06 alone 244.
   Suggested remediation target: contract.
   Suggested fix: keep provenance and pending-review wording in DEC-01, DEC-03, TDR-0089, 00-index, pm-notes, the ticket comment and the PR description; state only current behaviour plus a record pointer in AGENTS.md, the feature pages, guides and the m6 reference; scope TC-10, TC-06, PROOF-06, PROOF-12, AC-06, AC-09 and the two step texts to that, citing the decision once.

## Observations (no finding)

- **Irreversible sign-off.** Events seq 18 (2026-12-26T22:39:02Z) records the `irreversible` signature with reason "signed by the owner";
  it was written by this lane with role owner. Revision 14 disclosed that as delegated authority; revision 16 is silent on it. This is the
  pattern RFIND-08 carries (accepted by the PM to 2027-03-31), so it is not raised again; one clause in the PR description would close
  the disclosure.
- **Date rollover.** The `last_updated: 2026-12-27` pins hold while PH-04 lands on 2026-12-27; a later landing moves the pins with it.
- **Retired noun.** `scripts/checks/vocabulary-prose.ts` fails an unlisted whole-word `project` in AGENTS.md and `doc/guides/**`. The contract's
  own phrasing ("every host session, project and sibling lane" in PH-01-S02, "session/project exposure" in AC-06) is fine in the config
  comment and under `doc/spec/**`, which the scan does not govern, but must not be copied into AGENTS.md or the two guides.
- **Sync.** GH-686 edited the `related_changes` line of `engine-first-operations.md`; PH-04 edits the same line, so `sync <ref>` can meet
  a one-line conflict there. The pin file merges cleanly.
- **Round-start receipt.** `review round-start` landed for round 3 before the gate's plain answer was `yes`; the reader made the
  `--goal-changed` declaration after verifying the delta. The gate is served by the reader asking, as the spec provides.

## Note on the round-2 findings

`review verdict` moves every resolved finding to `closed`. I confirm the resolutions of RFIND-10, RFIND-11 and RFIND-12. RFIND-08 stays
accepted by the PM and is not re-raised. RFIND-13 is new and non-material: it fails no facet and earns no further round.

## Next

RFIND-13 stays `raised` until settled, and an open finding of any materiality keeps the definition of done "not met". Settle it without
another reading round: `jaiship review finding accept GH-567 RFIND-13 --by pm --reason <text> --expires <YYYY-MM-DD>`, or a
contract-author `resolve` with a note once the wording is narrowed. Then `jaiship workflow next GH-567`.
