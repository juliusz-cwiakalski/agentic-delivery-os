# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-567
Date: 2026-12-27
Pause Required: yes

Reader: readiness-reviewer (pre-code-reader), round 1, contract revision 4, state `pre_code_read`.
Bundle: `sha256:5fa0aee046ddb0e1689f3982dc026d49dd0d2f3db80328b60a540abb55d12957`, 84 lines, 25758 B.
Bundle `ticket` section missing (tracker read not supplied); the ticket was read with
`gh issue view 567 --repo juliusz-cwiakalski/agentic-delivery-os --json ...` (state OPEN, milestone 7
"M6: Efficient change delivery", one owner comment, none about a de-scope).
Flags: contract, thin-coverage, first-of-a-kind, irreversible. Shape: phased (PH-01..PH-03).
`jaiship plan validate GH-567` → valid, artifact `chg-GH-567-contract.yaml`, tier full, readyForDevelopment true.
Prior readiness records: none. `jaiship review finding list GH-567` before this round: 0 findings.

## Reproduction (what was established, what was not)

| # | Claim | Command / read | Observed |
|---|-------|----------------|----------|
| R1 | A lane seat cannot read the shell-output file the harness names for its own command (ticket problem) | long shell command, then `read` on the file the harness named | Harness saved output to `~/.local/share/opencode/shell/dfb543a2e58821b8e895fcc6c528e114b80ce0eb/sh_2b48ace39001ixC9FwKbwlwZp7.out`; `read` returned `{"error":{"type":"permission.rejected","message":"Permission denied: external_directory"}}`. Reproduced. |
| R2 | The refusal message (ticket scope 4 / done-when 4) | same result, and a `read` of the role's own `/tmp/opencode` scratch | Message is exactly `Permission denied: external_directory`; no allowed location is named. The tool result returned to the role carries no target path either; the documented "failure header naming the target path" was not observable from the role side. |
| R3 | Shell tree layout | `ls`/`find` over `~/.local/share/opencode/shell` (names and mtimes only, no content) | 115 directories, 29626 `sh_*.out` files, zero non-`sh_*.out` entries; `XDG_DATA_HOME` unset. Path shape of the ticket holds. |
| R4 | The directory is "the session's own" (ticket scope 1, contract OQ-01 / NG-02 / DEC-01 / AC-06) | `find <dir named for this session> -printf '%TY-%Tm-%Td' \| sort \| uniq -c` | 26700 files dated 2026-12-20 .. 2026-12-26 (20447 on 12-26) in the directory named for a session that started 2026-12-26T22:43Z and produced one file. **Not session-partitioned.** The 40-hex name is neither sha1 of the session id nor of the worktree path (not established what it derives from). |
| R5 | An admitted prefix cannot be escaped with `..` (AC-03 rests on it) | `read` of the role's own scratch file through `~/.jaiship-state/../../tmp/opencode/...` | Refused `Permission denied: external_directory`; consistent with canonicalisation for this path shape (symlink and other shapes not probed). |
| R6 | VFACT-06 characterization baseline | `bun test tests/checks/harness-lane-containment.test.ts tests/behaviour/context-get-section.test.ts tests/behaviour/context-bundle-determinism.test.ts` | exit 0, 39 pass, 0 fail, 415 expect() calls. Matches. |
| R7 | VFACT-07 consumer suites | the seven suites of `cmd-consumer-check` | exit 0, 54 pass, 0 fail, 364 expect() calls. Matches. |
| R8 | VFACT-02 block content | read `.opencode/opencode.jsonc` | 18 rule entries on lines 17-34, no shell rule, comment names the #468 residual. Matches, except VFACT-02's text says 19 rules (RFIND-09). |
| R9 | VFACT-04 / VFACT-05 | read `contracts/context-bundle.ts`, `domain/context-bundle.ts`, `commands/context.ts`, `output/context-text.ts`, `production.ts:18165` | No `scopes` on document, input, hash, handler or render; production supplies `runtime.scopes`. Matches. |
| R10 | Flag add-ons | read `packages/core/src/domain/change-brief.ts:413-438` | contract → pre-code reader + consumer check; thin-coverage → characterization first; irreversible → rollback plan + sign-off (events 17-18); first-of-a-kind → pre-code reader. All discharged. |

Not established: how the harness derives the shell-output directory name; whether a harness hook or
plugin can alter the permission refusal on 2.3.2; live evaluation of the six proposed rules (the block
is unchanged on base; evaluation checked by hand against the fixture semantics in
`tests/checks/harness-lane-containment.test.ts:196-268`, where the ordered rules resolve as the contract states).

## Facet Summary

- spec_completeness: FAIL (RFIND-01)
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL (RFIND-01, RFIND-02)
- decision_capture: FAIL (RFIND-02)
- system_spec_consistency: FAIL (RFIND-02)
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: FAIL (RFIND-01)

## Findings

1. [material|major] spec_completeness, cross_artifact_consistency, dod_defined — ticket GH-567 (Scope 4, Done-when 4) → contract `goal.nonGoals` NG-03, `decisions.openQuestions` OQ-02, DEC-03, AC-06 (RFIND-01)
   Gap: the ticket requires "A refused read names the location the role should have used" / "The refusal message names the allowed location". No AC, proof or phase delivers it; the contract replaces refusal-time naming with proactive naming (bundle scopes, AGENTS.md, docs) and AC-06 makes the docs state that the refusal prints no directory string. The gates therefore pass with a ticket requirement unmet, and no owner acceptance of the de-scope is recorded (pm-notes intake: "no blocking question"; ticket comments: one owner measurement comment).
   Reproduced: R2.
   Suggested remediation target: contract.
   Suggested fix: needs human input. Either the owner accepts the de-scope and it is recorded (ticket comment plus a contract revise marking OQ-02 / DEC-03 owner-accepted and naming the de-scoped done-when), or the contract adds a refusal-time mechanism (harness hook or plugin) with its own AC, proof and phase. Routing: `needs_human_input` → Pause Required: yes.

2. [material|major] decision_capture, system_spec_consistency, cross_artifact_consistency — contract DEC-01, OQ-01, NG-02, API-01, AC-06, PROOF-06, TC-06 (RFIND-02)
   Gap: the contract models the shell tree as session-partitioned ("`<session>`", "static session-unbound", "cannot bind one session") without a VFACT. R4 contradicts it: the directory named for this session holds 26700 files spanning seven days, so the directory is shared across sessions and sibling-lane output is intermingled with the lane's own. AC-06 would pin the untrue layout into six current-truth docs and the TDR-0089 amendment, whose C-3 requires every containment claim to be truthful.
   Suggested remediation target: contract.
   Suggested fix: add a command VFACT recording the observed layout (directory count, file count, date spread, command); reword OQ-01, DEC-01, NG-02, API-01, AC-06, PROOF-06 and TC-06 to the observed model; state the true exposure (every session of every project on the host; sibling lanes share the directory named for this lane).

3. [useful|major] cross_artifact_consistency — contract DEC-01, RSK-01, OQ-01, OQ-04; `.jaiship/config.yaml` surfaceMap (RFIND-03)
   Gap: every seat's read and grep surface widens to every shell-output directory on the host and the four edit-* seats can edit them; owner acceptance of the widening and the history-proposed `security` flag stay unconfirmed because no mapped surface is touched.
   Suggested remediation target: contract (OQ-01 decision record) / owner.
   Suggested fix: owner accepts the widening explicitly and decides `security` before PH-01.

4. [useful|minor] spec_completeness — `AGENTS.md`, contract API-04, AC-06, PROOF-07 (RFIND-04)
   Gap: the `/tmp` scratch refusal class (6 of 25 ticket hits) is answered only by naming `<changeFolder>/.local`; the harness instruction steering roles to `/tmp/opencode` is left uncountered.
   Suggested remediation target: contract (AC-06 / PROOF-07 wording).
   Suggested fix: state in AGENTS.md and the docs that `/tmp` and `/tmp/opencode` are external and refused under lane containment.

5. [useful|minor] cross_artifact_consistency — contract DEC-05, RSK-05, OQ-04 vs `flags.active` (RFIND-05)
   Gap: the decision text still says to leave `flags.active` empty and asks whether first-of-a-kind and irreversible will be confirmed; four flags are already active (events 12, 17, 18).
   Suggested remediation target: contract. Suggested fix: revise DEC-05, RSK-05, OQ-04 to the confirmed set.

6. [useful|minor] test_traceability — `work.commands` cmd-consumer-check, PH-01/PH-02 verify (RFIND-06)
   Gap: bundle and config readers outside every verify set (`obligation-watchlist`, `bundle-measures-amplification`, `served-time-format`, `change-surface-entrypoint`, `pm-seat-permissions`, `harness-seat-binding-config`, `contract-roster-pins`, `harness-seat-binding-invariant`, `contract-seat-inheritance`) first run at phase 9.
   Suggested remediation target: contract. Suggested fix: add them to cmd-consumer-check or a PH-01/PH-02 verify.

7. [useful|minor] plan_coverage — contract PH-03 executor vs `.opencode/agents/doc-syncer.md:69-79,118` (RFIND-07)
   Gap: six of PH-03's thirteen write paths (AGENTS.md, three pin suites, the changeset, the m6 context reference) lie outside the doc-syncer allowed surface. Systemic (76 of 98 delivered doc-syncer phases); no tracking ticket found.
   Suggested remediation target: contract (split PH-03 into a coder phase and a doc-syncer phase, as GH-528 did) and a toolsmith ticket.

8. [useful|minor] process — `events.jsonl` seq 17-18, commits 2a4d49cfe, 26a0dd2b4, fd53deed0 (RFIND-08)
   Gap: the owner gate signature is indistinguishable from an agent self-signature (PM agent ran `--role owner`; publish and "signed by the owner" 65 s apart in an autonomous lane). No tracking ticket found; one must be filed.

9. [cosmetic|nit] system_spec_consistency — contract VFACT-02 `observed` (RFIND-09)
   Gap: "contains 19 rules"; `.opencode/opencode.jsonc:17-34` carry 18 rule entries.

## Notes (no finding)

- The bundle hash becomes location-dependent once `scopes` (absolute host and worktree paths) is hashed; no in-repo consumer compares hashes across checkouts (`bundleHash` is only recorded in read telemetry). Noted for the PH-03 feature-context-bundle.md reconciliation.
- `review finding add-batch` is not composed in the installed revision (jaiship 0.0.0, build fe0e630); findings were recorded one by one.
- Bundle measure: 100 words per criterion against the 40-word warning target (`CONTEXT_BUNDLE_MAX_WORDS_PER_CRITERION`).

## Next

`jaiship workflow reopen GH-567 contract --reason RFIND-01` (PM). RFIND-01 needs the owner's answer before
the contract is revised; RFIND-02 is a contract revise (VFACT plus wording). No finding reopens delivery.
