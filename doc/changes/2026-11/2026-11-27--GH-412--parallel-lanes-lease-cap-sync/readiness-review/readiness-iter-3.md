# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-412
Date: 2026-11-28
Pause Required: yes (the reopening rule's cap is reached on a persistent critical gap: escalate to the owner rather than run a fourth loop. Finding 1 carries a default ruling so the decision is one line.)

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 3 findings - 1 critical (persistent: the residual of iteration-2 finding 1), 1 minor, 1 nit. Prior findings: 12 reviewed, 11 closed, 1 closed differently and still open on one clause (persistent). Six cosmetic observations are listed apart and fail no facet.

What improved since iteration 2 is real and verified: the three-way condition clash on the tail is gone, NFR-10 matches code truth, the fetch argv is pinned to `FETCH_HEAD` in all three artifacts, and every one of R26-R37 is carried in the artifacts. One gap survived both remediations, and it is the one that decides whether the re-entry rule can run at all.

## Verification performed

- Ticket #412 reloaded (body, milestone M4, labels `change`, `spec-ready`, `blocked`, four comments, all `OWNER` association). The three requirement-bearing comments of 2026-11-27 are unchanged. A fourth comment (2026-11-28T05:11:16Z) is the quota-block status that matches the pm-notes `blockers` entry and adds no requirement.
- Artifacts read in full: spec 1.5 (931 lines, 19 ACs, DEC-1..DEC-14, DM-1..DM-12, NFR-1..NFR-12, RSK-1..RSK-15, NG-1..NG-13), test plan 1.4 (2207 lines, 55 cases in 16 families, TP-R1..TP-R17), plan v1.2 (3340 lines, nine phases), pm-notes R1-R37. The working tree is clean at df0adc1f5, so the versions read are the committed ones.
- Each of R26-R37 located in the artifacts, not the pm-notes:
  - R26: spec F-5 (:229), AC-F5-3 (:617), AC-F5-4 (:618), Appendix C (:769-772, :798-801); test plan TC-SYNCTAIL-011 steps 1-2 (:1194-1195), TC-SYNCTAIL-012 step 5 (:1229); plan phase 5 (:2216-2270) and its exit criteria (:2518-2533).
  - R27: spec NFR-10 (:471), §16 merge adapter row (:592), Appendix A (:718); test plan TC-NOSHELL-001 step 1 (:1891); plan phase 4 (:1851-1876) and I-17 (:814-831).
  - R28: `fetch --no-tags --refmap= <remote> <base>` at 9, 6 and 3 places; the old form appears in no artifact.
  - R29: spec F-6 (:243), NFR-6 (:467), AC-F6-1 (:621); test plan TC-BEHIND-003 step 5 (:1417), TC-LOCKSTEP-003 (:1738-1741); plan fence (:628-633), phase 6 (:2747-2765).
  - R30: spec F-5 (:225), §8.1 (:402), §14 (:548), Appendix C step 1 (:748-751); test plan TC-SYNCTAIL-008 step 10 (:1100-1104); plan phase 5 step 3a (:2071-2080).
  - R31: spec F-5 (:229); zero "product surfaces" in the test plan body.
  - R32: spec NG-11 (:166), §16 (:600); test plan TC-DOCCHECK-001 step 4 (:1826); plan phase 9 (:3157-3167).
  - R33: spec DM-2 (:430); test plan TC-LANECAP-007 step 1 (:574); plan phase 1 (:1040-1053).
  - R34: spec F-5 (:228), §14 (:547), DEC-11 (:573); test plan TC-SYNCTAIL-003 arm E (:928, :936), TP-R16 (:2172); plan fence (:622-627).
  - R35: spec §8.1 (:396, :411); test plan TC-SYNCTAIL-013 step 8 (:1268); plan phase 9 merge-verify-deploy line (:3168-3173).
  - R36: spec §16 (:600), AC-F9-2 (:625); test plan TC-DOCCHECK-001 step 8 (:1830); plan phase 9 (:3174-3189).
  - R37: `verify gates <ref> --head <sha>` at 18, 26 and 10 places (the one old-form hit is the spec's own history row, :900); TC-SYNCTAIL-011 step 3 carries the DM-10 report pin (:1196); §1.3 is numbered 1-10 and maps AC-F5-2 with TC-SYNCTAIL-012; §1.2, §4 and §6 count the same five real-process places; the R3-era phrase survives only in history rows; §2 cites R11-R37.
- Ownership arithmetic re-counted: 19 ACs and 55 cases, each owned by exactly one phase (cases per phase 4, 14, 6, 3, 18, 5, 4, 0, 1). Every phase's `# AC:` and `# TC ownership:` comments agree with the header lists.
- Code truth re-read where a claim depends on it: `no-shell-dispatch.ts` lists `git/push.ts` (:83) and forbids `execFile` (:116-123); `no-shell-dispatch.test.ts:56` carries the push seam in FIXED_SURFACE; `merge.ts:9` imports `execFile` and is on neither list; `VERIFY_GATES_VERDICTS` (:23) and the `ci-green` reason set (:273-285) carry `ci-green`, `ci-failed`, `ci-pending`; `ConfigFailure` is location, `kind` and `code` (:60-63); `verify.ts:139` declares `flags: []`; the verify-gates handler appends the record at :544 and the capsule event at :549; `production.ts:3150-3153` resolves `dispatchBaseBranch` with the `CLOSEOUT_INTEGRATION_BASE` fallback; `queue.ts:1413` and `:1530` take the first live lease of the repository; `pm.md` carries step 8 at :377 and step 10 at :403; TDR-0079 is the highest record; `DispatchStatusData` (:169-190) and the lane record (:693-724) carry no sync fact; `feature-dispatch-engine.md:112` and `:140` (a clean session exit is terminal; a spawn receives the fresh lifecycle prompt); `feature-merge-verify-deploy.md:162-166`; TDR-0079:396 (an already-up-to-date push is `pushed`).
- One git probe under `tmp/tmpdir`, removed. In a clone with the configured refspec, run from a linked worktree, `fetch --no-tags --refmap= <remote> <base>` left every `refs/remotes/**` ref unchanged and wrote `FETCH_HEAD` in that worktree's private git directory only (absent from the main worktree and the common directory), and the fetched head was readable as an object. The control without `--refmap=` moved the tracking ref. R28's claim and RSK-1's no-contention argument hold.
- Disclosure. A first attempt at that probe was mis-scoped: a relative `cd` climbed out of the throwaway directory, and two of its lines ran in this delivery checkout. They were `git fetch --no-tags --refmap= origin main` and `git fetch -q --no-tags origin main`, two read-only network fetches of the real remote. They rewrote one transient file, `.git/worktrees/jaiship-GH-412/FETCH_HEAD` (117 bytes, 06:27:48Z), and moved nothing: `refs/remotes/origin/main` is `003a06307` before and after, no reflog entry exists at that time, HEAD is `df0adc1f5` on the feature branch, no branch or worktree was created, and the working tree has zero changes. This review is read-only for the checkout, so the write is reported here. The file was left in place: removing it would be a second write, and git overwrites it on every fetch. Cleanup, if wanted, is the PM's call.

## Findings

1. [critical] [persistent] spec_completeness / ac_quality / cross_artifact_consistency — spec#F-5 "The evidence sequence (one rule)" (:229), "`sync` answer (machine)" (:403), AC-F5-3 (:617), AC-F5-4 (:618), Appendix C step 2 (:769-772) and its re-entry note (:798-801), §7.3 (:385); test-plan#TC-SYNCTAIL-011 steps 1-2 (:1194-1195), TC-SYNCTAIL-012 steps 4-5 (:1228-1229), TC-SYNCTAIL-001 step 3 (:867), CB-1 (:2189); plan#phase 5 tail comment (:2219-2243), re-entry (:2251-2270), the `pm.md` edit (:2348-2360)
   Gap: The one rule is a lane-run instruction, and its branch condition is "the family records a consumed iteration (a record carrying `iteration`, read by the one bounded family read `sync` performs)". That read happens inside the `sync` command. Its result reaches the lane only through the answer, and the answer is declared not to carry it: `iteration` is "present exactly when this invocation completed a merge", and the plan states outright that "a first up-to-date run and a re-entry both answer `up-to-date` without it" (:2228-2229). No other lane-invocable surface exposes the fact: `dispatch status` gains only `behind`, surfacing the sync record there is deferred (§7.3), and the lane record carries no sync member. The rule's executor is the session, and a re-entry after a clean session exit is a fresh spawn with the lifecycle prompt, which is the path the spec itself prescribes for a pending or unknown CI (raise `lane.ci-wait` and re-run the tail, :230 and :672). On that path the session chooses between AC-F5-3's branch ("keeps today's tail: no gate re-run, no extra push, no CI read") and AC-F5-4's branch (the full evidence sequence) from lane-visible facts the spec declares identical: `up-to-date`, exit 0, no `iteration`, `behind: false`, one record without `iteration`. The first choice creates the pull request on a range the gate never passed, which is ticket requirement 4 broken and the failure iteration-2 finding 1 named. The second adds a gate run, a push and a CI read to every never-synced lane, which breaks AC-F5-3 and NFR-1. No test can see the choice (CB-1), so the battery stays green either way. This is the last clause of iteration-2 finding 1, "no artifact names the fact a lane reads to know it is on the re-entry path": R26 named the condition that decides, not a fact the lane can read. A lesser clause of the same rule, "no pull request exists yet", likewise names no lane-readable source; the phase state implies it in practice.
   Suggested remediation target phase: specification
   Suggested fix: Give the lane a readable fact and key the instruction on it. Default: one additive boolean on the `laneSync` answer, present on every `sync` form, read from the family read the invocation already performs (no new read, record kind or evidence reference), saying whether the family records a consumed iteration. Declare it in §8.1, DM-12 and the declared-growth lists (§1, §7.1, Appendix G); state the rule as "whenever `sync` answers that the family records a consumed iteration" and reword R26's "never the current answer" to "never the `iteration` member". Then in test_planning: TC-SYNCTAIL-008 step 3 (the presence rule), TC-SYNCTAIL-001 step 1 (`false`), TC-SYNCTAIL-012 step 4 (`true`), TC-SYNCTAIL-011 steps 1-2 (the instruction names the member). In delivery_planning: phase 5 steps 2 and 6 and the tail comment. Alternatives: carry the fact on `dispatch status` (un-deferring part of §7.3), or drop the no-work arm so the sequence runs for every tail that is not behind, which changes the delivered cap-1 tail and is owner-visible.

2. [minor] cross_artifact_consistency / spec_completeness / ac_quality — spec#F-4 "The record" (:217), "The base branch" (:225), §8.1 answer and base resolution (:402-403), §8.2 (:421), DM-4 (:432), §10 (:477), §22 (:673), Appendix D (:816-818, :839); test-plan#TC-SYNCFACT-001 steps 1 and 6 (:742, :747), TC-SYNCTAIL-008 step 10 arm C (:1103), TC-SYNCTAIL-007 arm C (:1057), TP-R1 (:2157), TP-R8 (:2164); plan#phase 5 step 3a (:2076-2080)
   Gap: A `failed` record has no declared member presence for `baseRef` and `baseHead`. Seven passages of the spec and TP-R1 write one record "per invocation that fetched". R30's arm appends one `failed` record from an invocation that "performs no fetch", and a refused fetch, the other source of `failed`, produces no base head either. DM-4 and Appendix D list both members unconditionally, and TC-SYNCFACT-001 step 1 asserts the exact member set including both on its `failed` record, while TC-SYNCTAIL-008 step 10 arm C requires that record to carry "no `baseHead`" and TP-R8 says the base-resolution `failed` record has no base head. The two steps cannot both pass. The validator's required-member rule for `failed` is undeclared: an implementation that requires `baseHead` rejects the R30 record as `state.write.failed`, so the `recorded: true` that arm C asserts is unreachable. The machine answer lists `baseRef` and `baseHead` without presence rules, so the refused-fetch and unresolved-base answers are unshaped as well.
   Suggested remediation target phase: specification
   Suggested fix: In DM-4, Appendix D and §8.1 declare `baseRef` present exactly when a base branch resolved and `baseHead` present exactly when a base head was fetched (both absent on the unresolved-base `failed` record; `baseHead` absent on a refused-fetch `failed` record). State the record rule as "one record per default-form invocation that reached a recordable outcome: one that fetched, or the one that resolved no base". In test_planning: give TC-SYNCFACT-001's `failed` arm its own member set and the validator's required-member rule, and name the no-fetch `failed` record in TP-R1.

3. [nit] spec_completeness — spec#§8.1 `verify gates <ref> --head <sha>` row and contract (:396, :411); test-plan#TC-SYNCTAIL-013 step 5 (:1265); plan#I-19 (:848-858)
   Gap: `verify` is one command definition whose handler dispatches on the first positional (`packages/cli/src/commands/verify.ts:139`). A flag declared on it is parsed for `verify change` and `verify deploy` as well, and no artifact says what `verify change <ref> --head <sha>` does. No lane or operator composes that form.
   Suggested remediation target phase: specification
   Suggested fix: One sentence ("`--head` is accepted with `gates` only; with `change` or `deploy` it is the delivered `input.value.rejected` before any read") and one arm in TC-SYNCTAIL-013 step 5.

### Cosmetic observations (not findings; no facet fails on them)

- Spec §8.5 (:449) sums up the cap-1 tail as "today's plus one fetch, one local behind test, the CI-only head read" without the family-record condition AC-F5-3 states.
- "Writes only `FETCH_HEAD`" (spec :226, :574; plan :602-607): the fetch also writes objects to the shared store. What the tests assert, no `refs/remotes/**` change, is true and now probed.
- Plan phase 7 (:2947-2951) still says "whatever the test plan's "(new)" label says"; test plan 1.3 and later label that suite Existing - Update.
- Matrix symmetry: §3.1 maps AC-F5-4 to TC-SYNCFACT-004 and AC-F6-1 to TC-LOCKSTEP-003 (:109, :112), while §1.3 items 1 and 7 (:65, :71) and those two cases' Related IDs (:242, :271) omit the AC. Same class as the iteration-2 finding 12(d) cell, which is fixed.
- TC-SYNCTAIL-003 arm E proves that an untracked file does not refuse over an injected transport (:928, :936); the real-git arms of TC-SYNCTAIL-009 step 4 (:1132) cover only the refusing preconditions. One real-git positive arm would make the clean-tree definition as strong on its permissive half.
- TC-SYNCTAIL-007 arm C (:1057) says "two reachable sub-forms"; a `failed` record from a refused fetch is a third newest-record shape `--check` can meet outside the tail. The general no-base rule already covers it.

## Prior findings

| # | Iteration-2 finding | Status | Where it now stands |
|---|---|---|---|
| 1 | One tail condition stated three ways (critical) | closed differently; **still open on one clause (persistent)** | The clash is closed: spec F-5 (:229), AC-F5-3 (:617), AC-F5-4 (:618), Appendix C (:769-772, :798-801); test plan TC-SYNCTAIL-011 steps 1-2, TC-SYNCTAIL-012 step 5; plan phase 5 (:2216-2270, :2518-2533) all state the one rule, the gate re-runs before the push on all six arms, and the CI read is conditioned. The last clause, the fact a lane reads to know it is on the re-entry path, is not closed: the named observable is not on any lane-readable surface. Finding 1 above. |
| 2 | Merge seam wrongly on the no-shell surface (major) | closed | Spec NFR-10 (:471), §16 (:592), Appendix A (:718); test plan TC-NOSHELL-001 step 1 (:1891), NFR-10 row (:196); plan phase 4 (:1865-1876), I-17 (:814-831), exit criterion (:1977-1979). Matches `no-shell-dispatch.ts` and `merge.ts:9`. |
| 3 | Fetch argv updates a shared remote-tracking ref (major) | closed | `--refmap=` in spec F-5 (:226), DEC-12 (:574), RSK-1 (:489), RSK-14 (:502); test plan TC-FETCH-001 steps 1 and 8 (:1293, :1300), TC-SYNCTAIL-002 step 2 (:896); plan fence (:598-610), phase 4 (:1750-1760). Probed: no `refs/remotes/**` change, `FETCH_HEAD` per worktree. |
| 4 | Family read "zero times when not computable" unsatisfiable (minor) | closed | Spec F-6 (:243), NFR-6 (:467), AC-F6-1 (:621); test plan TC-BEHIND-003 step 5 (:1417), TC-LOCKSTEP-003 (:1738-1741); plan phase 6 (:2747-2765), exit criterion (:2839-2846). |
| 5 | Base resolution and the pre-change lane (minor) | closed | Spec F-5 (:225), §8.1 (:402), §8.5 (:455), §14 (:548), Appendix C step 1 (:748-751); test plan TC-SYNCTAIL-008 step 10 (:1100-1104); plan phase 5 step 3a (:2071-2080). Residual introduced by the fix: the `failed` record's shape (finding 2 above). |
| 6 | Step id and "product surfaces" (minor) | closed | Spec F-5 (:229): `pr_creation` is the step whose id is `10`, the gate instruction the one the step whose id is `8` uses. Zero "product surfaces" in the test plan body; TC-SYNCTAIL-011 step 1 (:1194). Matches `pm.md:377` and `:403`. |
| 7 | "Pre-PR push remains first" (minor) | closed | Spec NG-11 (:166), §16 (:600); test plan TC-DOCCHECK-001 step 4 (:1826); plan phase 9 (:3157-3167). |
| 8 | Worktree-guard "bounded detail naming both values" (minor) | closed | Spec DM-2 (:430); test plan TC-LANECAP-007 step 1 (:574); plan phase 1 (:1040-1053), exit criterion (:1191-1194). Matches `ConfigFailure` (:60-63). |
| 9 | What consumes the iteration, and "clean" (minor) | closed | Spec F-5 (:224, :228), NFR-4 (:465), NFR-5 (:466), §14 (:547), DEC-11 (:573); test plan TC-SYNCTAIL-003 arm E (:928, :936), TP-R16 (:2172); plan fence (:591-597, :622-627). |
| 10 | Head mode's no-append posture undeclared (minor) | closed | Spec §8.1 (:396, :411), §16 (:594), AC-F5-5 (:619); test plan TC-SYNCTAIL-013 step 8 (:1268); plan phase 5 (:2159-2163), phase 9 (:3168-3173). |
| 11 | Two pages missing from AC-F9-2 and §16 (nit) | closed | Spec §16 (:600), AC-F9-2 (:625); test plan TC-DOCCHECK-001 step 8 (:1830); plan phase 9 (:3174-3189). |
| 12 | Small inconsistencies (a) to (f) (nit) | closed | (a) AC-F5-5 (:619) and TC-SYNCTAIL-011 step 3 (:1196); (b) `verify gates <ref> --head <sha>` throughout; (c) TC-SYNCTAIL-006 steps 1-3 (:1030-1032), TP-R3 (:2159); (d) §1.3 items 1-10 (:65-74); (e) removed from every body, history rows aside; (f) §2 (:79). Two asymmetric matrix cells of the same class remain cosmetic (above). |

## Decision routing

- `change` (record in the change docs as a ruling after R37): finding 1 (a readable fact for the lane; the default keeps every AC as written), finding 2 (the `failed` record's presence rules and the record rule), finding 3.
- `system` / precedent-setting: none new. TDR-0080's sync-before-PR history shape (plan phase 8) should name whatever fact finding 1 settles on.
- `needs_human_input`: finding 1, by the reopening rule's cap. It is not a product question: the default adds one answer member to a command this change introduces. It is escalated because the same clause survived two remediations, and the owner is the one the rule names for that case.

## Next remediation targets

1. Escalation: this is iteration 3 of about 3 and the critical gap is persistent. Take finding 1 to the owner with the default ruling. Do not run a fourth loop on the same clause.
2. specification: findings 1, 2, 3.
3. test_planning: findings 1, 2, 3.
4. delivery_planning: findings 1, 2, 3 (comment alignment only; every path and owner stays).
