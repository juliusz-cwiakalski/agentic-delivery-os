# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-567
Date: 2026-12-27
Pause Required: no

Reader: readiness-reviewer (pre-code-reader), round 2 (targeted delta re-review), contract revision 14, state `pre_code_read`.
Bundle: `sha256:408c8a92b3024ab9cf38fa78ea34cd14838e8f0f21b7042a779f0a4a86e9d0c4`, 95 lines, 33903 B, 145 words per criterion (warning).
Bundle `ticket` section missing (tracker read not supplied); ticket re-read with `gh issue view 567`: still OPEN, body unchanged
(done-when "The refusal message names the allowed location." stands), one owner comment (2026-12-20 measurement), none about a de-scope.
`jaiship review rounds allowed GH-567 --reader pre-code-reader --round 2` → allowed (earned by round 1's material findings; ceiling 3).
`jaiship plan validate GH-567` → valid, tier full, readyForDevelopment true.

## Scope of the re-review

Delta read: `git diff a2940c148..HEAD` touches only the change folder (contract rev 4 → 14, open-items, pm-notes, events, review records);
no source or doc drift from the merge base `fe0e6308a` outside `doc/changes/`. The contract was compared field by field between the
revision-4 blob and HEAD (`git show a2940c148:<contract>` parsed against the working file). Facets not touched by the delta inherit
round 1.

Evidence reused at the same contract bytes: `lint change` (events seq 43, head `afa6af3f5`, nine gates pass) and `preflight`
(seq 44, pass); the contract is byte-identical from `afa6af3f5` to HEAD (`git diff --stat` empty), so neither was re-run.

## Verification of the delta against the round-1 findings

| Item | Result | Evidence |
|---|---|---|
| A. RFIND-01 | Partly met; root cause persists (RFIND-10) | OQ-02/DEC-03 record the de-scope with its provenance; AC-09 → PROOF-12 (TC-10) + PROOF-13 (TC-04); goal, NG, RSK-02, PH-02/03/04 carry it. The record calls it "owner acceptance under user-delegated autonomous owner authority"; see RFIND-10. |
| B. RFIND-02 | Met | VFACT-11 added (command kind); OQ-01, DEC-01, NG-02, API-01, AC-01/02/06, PROOF-01/02/06, TC-01/02/06 reworded to the shared host tree. Residual-scan of the contract: no `<session>`, "session-unbound" or "session directory" left; the three remaining "per-session" mentions state that no per-session partition exists. Time-bound counts: RFIND-11. |
| C. RFIND-03 | Partly met | Security left unconfirmed as history-only with no mapped surface (consistent with the surface map and with GH-528, which widened the same block without `security`). The widening's "owner acceptance" half is RFIND-10. |
| D. RFIND-04 | Met | `/tmp` and `/tmp/opencode` refusal in AC-03, AC-06, AC-09, PROOF-03, PROOF-07, TC-03, TC-07, TC-10, PH-01-S02, PH-03-S01, API-01/API-04. Reproduced in round 1 (R2): a `read` of the role's own `/tmp/opencode` file is refused. |
| E. RFIND-05 | Met | DEC-05, RSK-05, OQ-04 now name the confirmed set (contract, thin-coverage, first-of-a-kind, irreversible). |
| F. RFIND-06 | Met | Nine suites added to `cmd-consumer-check` (16 suites) with impact answers; PROOF-10 and AC-07 cover them. VFACT-12 reproduced: `bun test <nine suites>` → 75 pass, 0 fail, 1040 expect() calls. |
| G. RFIND-07 | Met | PH-03 (coder): AGENTS.md, m6 reference, three pin suites, changeset. PH-04 (doc-syncer): seven paths, all inside `doc/spec/**`, `doc/guides/**`, `doc/decisions/**`. Dependencies PH-04 → PH-01, PH-02, PH-03. PH-03's own verify (`cmd-release-check` = seat-prompts + changeset-additivity; `cmd-consumer-check`) reads no PH-04 document, so the doc pins it commits are first evaluated by PH-04's `cmd-docs`. |
| H. RFIND-09 | Met | VFACT-02 now says 18 rule entries on lines 17-34. |

Structural checks on the revision: criteria → proof join is complete (AC-01..AC-09 each have a proof; PROOF-08 moved from AC-07 to
AC-06, AC-07 keeps PROOF-09/10; PROOF-13 shares TC-04 with PROOF-04; lint `proof-join` pass). Every cited command is a `bun test`,
`pnpm typecheck` or `pnpm check:boundaries` vector admitted by the command policy. Phase titles pass the write-time grammar.

## Reproduction this round

| # | Claim | Command / read | Observed |
|---|-------|----------------|----------|
| R1 | VFACT-12 nine suites on base | `bun test` over the nine files | exit 0, 75 pass, 0 fail, 1040 expect() calls. Matches. |
| R2 | VFACT-11 commands reproduce their numbers | the four cited `find` commands and `printenv XDG_DATA_HOME` | 115 (`-maxdepth 2 -type d`), 30985 `sh_*.out`, **3** non-`sh_*.out`, `XDG_DATA_HOME` unset. Recorded: 115 / 29626 / 0. The three are `gh566-add-batch.log`, `gh566-finding-list.log`, `gh566-verdict.log` directly under `shell/`, dated 2026-12-26 23:48. Not reproduced as recorded (RFIND-11). |
| R3 | Who accepted on the owner's behalf | `git show 63065cbaf 218ac639c` (open-items diffs), `git log --format='%an <%ae>'` | Question published `askedAt 2026-12-26T23:08:12Z`, text ending "Confirm both under delegated owner authority?", default equal to the later answer; answered by commit `218ac639c` at 23:08:54Z (42 s). Both commits authored and committed by the lane identity `juliusz-cwiakalski <…users.noreply.github.com>`; the human's 285 commits on the base carry `Juliusz Ćwiąkalski <juliusz@cwiakalski.com>`. |
| R4 | Can the channel attribute the answerer | read `doc/spec/features/feature-blockers.md:79-90`; `env` (names only) | "an absent or unrecognized value resolves to `owner`"; no `*CALLER_AUDIENCE*` variable in this lane. The landed answer therefore does not establish who decided. |
| R5 | Is a delegation recorded anywhere | grep for delegat* / owner authority in `.jaiship/config.yaml`, `doc/spec`, `doc/guides`, `doc/decisions`, `AGENTS.md`, `.opencode/agents`, `.ai/agent`, pm-notes, ticket; process listing | No delegation record. No `ceo-loop` / `deliver-ticket` / `opencode-session` process on the host; this shell's ancestor is `opencode-pty` started 2026-12-25 11:07 (an interactive session). `ceo.md` documents "user-delegated autonomous authority" for the CEO role only, and reserves decisions and blocker answers to the owner or the CEO role. |
| R6 | What TDR-0089 lets a lane record as acceptance | read TDR-0089 lines 2-6, 28, 232, 338-339, 429, 477; `doc/decisions/00-index.md:286` | `status: Proposed`, `decision_date: null`; "human acceptance at the … pull-request review; AI does not accept this R2 record"; GH-528's amendment precedent: "amended in place; the owner reviews the amendment at the GH-528 pull request". |
| R7 | Shell and the external gate | a shell command reading `/proc/<pid>/cmdline` | Refused `Permission denied: external_directory`. A path-bearing shell command is gated too; recorded as a datum for OQ-03's hit count, no finding. |

Not established: whether the owner gave a standing delegation in the interactive session (the answer's wording is consistent with
that and with a lane default; nothing durable distinguishes them); how the shell-output directory name derives.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL (RFIND-10)
- decision_capture: FAIL (RFIND-10)
- system_spec_consistency: FAIL (RFIND-10; useful RFIND-11, cosmetic RFIND-12)
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material|major] decision_capture, system_spec_consistency, cross_artifact_consistency — contract DEC-01, DEC-03, DEC-05, OQ-01, OQ-02, OQ-04, NG-02, AC-06, AC-09, PROOF-06, PROOF-08, PROOF-12, TC-06, TC-08, TC-10, PH-03-S01, PH-04-S01, `deliveryRequest.description`, `squash.commitMessage` → `doc/decisions/TDR-0089…md:28` (RFIND-10)
   Gap: the contract asserts as fact that the owner accepted the done-when 4 de-scope and the containment widening (13 × "user-delegated autonomous owner authority", 33 × "owner accepted") and makes TDR-0089, six current-truth docs, the pins, the PR description and the squash message state it. TDR-0089's governance defines acceptance as the human's at the pull-request review and says AI does not accept the record; its GH-528 amendment precedent says the owner reviews the amendment at that change's pull request. The only acceptance record is the lane's own typed question #1, answered 42 s later by the lane identity with a default-equal text, through a channel that resolves an unnamed caller to `owner`; no delegation is recorded; the ticket's done-when 4 is unamended.
   Suggested remediation target: contract.
   Suggested fix: reword to what is true whether or not a delegation was given in session — "decided 2026-12-27 under delegated autonomous authority (typed question #1); the owner reviews the TDR-0089 amendment and the de-scope at the GH-567 pull request" — and name the deciding principal in pm-notes. Keep "owner-accepted" out of AC-06, AC-09, the proofs, TCs, the two step texts, the delivery request and the squash message; let the PR description present the de-scope as subject to the owner's review. No human input is needed before delivery: the acceptance point is the pull request the human already holds.

2. [useful|minor] system_spec_consistency — contract VFACT-11, PH-04-S01 (RFIND-11)
   Gap: the cited commands no longer reproduce the recorded counts (115 / 30985 / 3 against 115 / 29626 / 0); the non-`sh_*.out` files are agent-written logs under `shell/`; PH-04-S01 would write the counts and the "zero non-`sh_*.out`" claim into current-truth docs and TDR-0089.
   Suggested remediation target: contract. Suggested fix: stamp VFACT-11 with its observation time, keep counts and the zero claim out of the doc and TDR instructions, state that non-`sh_*.out` files may appear.

3. [cosmetic|nit] system_spec_consistency — contract AC-06, API-04, DEC-04, PROOF-06, PROOF-08, TC-06, TC-08, PH-03-S01, PH-04-S01 (RFIND-12)
   Gap: `last_updated: 2026-12-26` is pinned for an amendment PH-04 performs on 2026-12-27 or later.
   Suggested remediation target: contract. Suggested fix: pin the PH-04 delivery date.

## Note on the round-1 findings

`review verdict` moves every resolved finding to `closed` (`packages/core/src/domain/finding-lifecycle.ts:662-686`), so this round's
verdict closes RFIND-01..07 and RFIND-09. I confirm the resolutions of RFIND-02, 04, 05, 06, 07 and 09. For RFIND-01 and the
acceptance half of RFIND-03 the resolution is not confirmed; the gap is carried by RFIND-10. RFIND-08 stays accepted by the PM
(expiry 2027-03-31) and is not re-raised.

## Next

`jaiship workflow reopen GH-567 contract --reason RFIND-10` (PM). One wording revision of the contract; RFIND-11 and RFIND-12 can
ride the same revise. A further round needs `jaiship review rounds allowed GH-567 --reader pre-code-reader --round 3` (ceiling 3).
