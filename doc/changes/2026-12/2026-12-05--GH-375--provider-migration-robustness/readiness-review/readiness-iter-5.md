# Readiness Review Iteration 5

Verdict: READY
Work Item: GH-375
Date: 2026-12-05
Pause Required: no

Reviewer: `@readiness-reviewer` (independent of `@spec-writer`, `@test-plan-writer`, `@plan-writer`).
Scope: the bounded pass the PM asked for after iteration 4. Two questions only: is finding 37 closed, and did the v1.4 edits introduce a new blocker. Closed findings are not re-litigated.
Inputs: spec v1.2 (18 ACs; commit 5564f4f44, unchanged since iteration 3), test plan v1.4 (28 cases; commit 784a96dee, working tree clean), plan (`delivery.plan.v1`; commit 1820712a5, unchanged; re-validated here with `jaiship plan validate GH-375 --json`: `valid`, `readyForDevelopment: true`), pm-notes, TDR-0087 (untracked, last modified 09:21, before iteration 2), ticket GH-375 loaded from the tracker (`gh issue view 375`: OPEN, label `change`, milestone `M4: Jaiship-native delivery`, title equal to the spec's, updatedAt 2026-12-05T05:44:01Z, before the change folder existed), `doc/spec/**` (no page differs from `main-tools` on this branch), and source read only. The delivered `createConfigProgram` + `runCli` composition was executed on a scratch tree under `tmp/tmpdir`, composed as `tests/behaviour/provider-migrate.test.ts` composes it and with no audit seam; the scratch was removed. No artifact and no source file was edited; this record is the only write.
Prior readiness records: `readiness-iter-1.md` to `readiness-iter-4.md`. Numbering continues; new findings start at 39.

**Result.** Finding 37 is **CLOSED**. The v1.4 edits introduced **no new blocker**. One new nit (39), older than v1.4 and not blocking. **No blocker remains.** READY by the full gate; the trivial-change override is not used.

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

Counts: 0 blocking. 1 nit new. Prior findings 14 to 38: 15 CLOSED, 5 PARTIAL, 5 OPEN, all minor or nit.

Reading of the facets (unchanged from iterations 2 to 4): a facet fails when an artifact cannot hold as written, meaning an AC or a case that is false for an input its own Given admits, or two artifacts that demand opposite outcomes for one input. Under-coverage and wording drift that need no contract decision are minor and do not fail a facet. Iteration 4 failed `test_traceability` and `system_spec_consistency` on finding 37 alone; both pass now that it is closed.

## Part 1: Finding 37

**CLOSED.** The v1.4 wording was compared with the carrier's code and with an executed run of the delivered composition.

Executed, with two delivered refusal reasons: run-level `no-source` in four mode arms (human, `--json` in the default interactive mode, `--json` in scripted mode, human in scripted mode), and a lone selected source refused `shell-construct` in human mode and under `--json`:

- Exit `1` in every arm.
- The error stream is exactly two non-empty lines: `jaiship: provider.migrate.refused`, then `summary: provider migrate legacy refused (<reason>)…`. No `cause:` line, no `migrate …` line, one trailing newline. Within each reason the two lines are identical across its mode arms.
- Human stdout is empty (0 bytes) in both modes.
- `--json` stdout is the error envelope only: keys `schemaVersion, runId, exitCode, timing, error` (interactive) or `error, runId` (scripted); no `data` member; `error.code === "provider.migrate.refused"`.
- Control: the delivered all-unmapped run, which exits 0 with data today, writes its `migrate sources:` and `migrate unmapped:` lines on the error stream. That confirms the report lines ride the success result and a refusal carries none.

Read in the carrier (`packages/cli/src/index.ts:614-620`, `diagnosticFor`): line one is `<binary>: <message ?? code>`; `message` is set only by `invocationFailure` (`:440-444`); a `cause:` line is added only for `config.value.invalid` (`:429`); a `summary:` line only when a summary exists. The migrate refusal returns `{ error: { kind, code, summary } }` with no `warnings` (`packages/cli/src/commands/provider.ts:251-266`, `:534`), and the provider command defines no `humanFailureText`, so nothing reaches stdout in human mode. `writeOutput` writes the diagnostic to the error stream whether or not `--json` is present (`packages/cli/src/output/serialize.ts:110-113`). The only path to a further line is a failed audit write (`index.ts:700-733`), and the declared composition injects no audit seam (test plan §6.1).

| `TC-MIG-032` clause, total refusal (`chg-GH-375-test-plan.md:827`) | Carrier | Holds |
|---|---|---|
| Human stdout carries no proposal | No human text on a failure for this command | Yes, executed |
| Diagnostic stream carries the delivered failure diagnostic and nothing else | Two lines | Yes, executed |
| The brand-prefixed identity line `<binary>: provider.migrate.refused` | `${brand.binaryName}: ${code}` | Yes; this is what `doc/spec/features/feature-result-contract.md:88` requires ("prefixed with the brand binary name and written to the injected error stream") |
| Exactly one `summary:` line | One; the refusal summaries are single-line by construction (`packages/core/src/provider/migrate.ts:476-482`) | Yes, executed |
| In human mode and under `--json` alike | Diagnostic written regardless of `emitEnvelope` | Yes, executed |
| `--json` stdout carries only the error envelope and never `data` | Envelope keys as listed above | Yes, executed; satisfies the same spec line's "never enter the machine output" |
| `error.code` is `provider.migrate.refused` | `toErrorObject` | Yes, executed |
| The `summary:` line carries the reason, paths, reasons, lines and the all-unmapped names | New behaviour, built inside plan phase 1 (`migrate.ts`) and phase 2 (`edge.ts`) scope; spec §16.1's example is one line (`chg-GH-375-spec.md:444`) | Satisfiable inside the declared scope |
| No `migrate …` line family in either mode | No `warnings` on a refusal | Yes, executed |

The mutation note (`:831`) now fails a `migrate …` line family or a second `summary:` line by name, and the "nothing else" clause catches any other extra line. The identity is asserted twice, as `error.code` and as the brand-prefixed line, and no longer as a member of the summary text.

The rest of the correction:

- `TC-MIG-025` arm 4 (`:594`) reads "(AC-F8-1 permits no report line family beside the single summary)", which is AC-F8-1's own clause ("the human stream carries no `migrate sources:`/`migrate mapped:` line family", `chg-GH-375-spec.md:475`).
- No line-count claim remains. A search for "exactly one line", "single line", "one line", "second diagnostic" and like phrases over the test plan, the spec and the plan finds only the revision log, where the phrase appears as history (`:1333`, `:1334`).
- Spec, plan and TDR-0087 are unchanged, so the fix is confined to the test plan, as iteration 4 asked.

## Part 2: The v1.4 Edits

The whole v1.3 to v1.4 diff was read: 7 insertions, 6 deletions, five hunks (front matter version, `:88`, `:594`, `:827` and `:831`, revision log `:1333-1334`).

| Check asked for | Result |
|---|---|
| 18 AC rows still match spec §17 | **Yes.** Mechanically: 18 rows on each side, same identifiers in the same order. The rows are untouched by v1.4 (no hunk in `:94-116`); iteration 4 compared them with the ACs row by row. |
| 28 cases, index = details = automation, no orphans | **Yes.** Mechanically: 28 index rows, 28 detail headings, 28 automation rows, contiguous `TC-MIG-016`..`043`. The 36 AC-to-case pairs are identical in §3.1 and in the index. No case without an AC, no AC without a case. Each case is owned by exactly one plan phase (11 + 10 + 6 + 1). |
| `TC-MIG-025`, `026`, `040`, `041` total-refusal expectations still agree with AC-F8-1 | **Yes.** `TC-MIG-025` arms 3 to 5 (`:593-595`), `TC-MIG-026` (`:626`), `TC-MIG-040` (`:1071-1074`), `TC-MIG-041` (`:1101-1102`), and the unchanged `TC-MIG-021` (`:459-460`) and `TC-MIG-022` (`:489-491`): no proposal, the summary on the diagnostic stream, `--json` only the error envelope, no `data`, exit 1, nothing written. None states a line count. |
| The §3 coverage paragraph matches the rows | **Yes.** Mechanically: five (`AC-NFR7-1`), four (`AC-F2-3`), three (`AC-F1-1`, `AC-F4-2`), two for seven criteria, one for seven; every named case equals its §3.1 row. Finding 38 is closed. |
| Revision log | The 1.3 row is annotated ("as corrected in v1.4") and keeps the fact of what 1.3 asserted; the 1.4 row is added. The original 1.3 wording is in commit 3ed704e27. |
| Finding 21 not reopened by the arm 4 edit | Only the parenthetical changed; the arm still asserts that the mention rides inside the single refusal summary. CLOSED. |

## Findings

39. [nit] test_traceability — test-plan `TC-MIG-018` Related IDs (`chg-GH-375-test-plan.md:359`) and `TC-MIG-019` Related IDs (`:386`) vs the §5.1 index (`:255`, `:256`) and the §3.1 rows (`:98`, `:101`, `:103`, `:115`)
    Gap: `TC-MIG-018` lists `AC-F2-3` and `TC-MIG-019` lists `AC-NFR7-1` under Related IDs, while neither the index AC Coverage nor the §3.1 rows names those pairs (AC-F2-3's owners are `TC-MIG-021`, `022`, `025`, `041`; AC-NFR7-1's are `TC-MIG-022`, `035`, `036`, `038`, `040`). The two lines are identical in every committed test-plan version since 1.0, so v1.4 did not introduce this; it is reported because this pass compared the Related IDs lines mechanically for the first time. The index and §3.1 are the traceability of record and they agree: no criterion loses an owner and no case is an orphan.
    Suggested remediation target phase: test_planning
    Suggested fix: mechanical, in any later test-plan edit: drop the two labels, or add the two pairs to the index and to §3.1 together. Not required before delivery.

## Prior Findings Re-Checked

Iteration 1 (1 to 13): 1 to 6, 8, 10 and 13 CLOSED; 7 and 9 CLOSED through 18 and 22; 11 and 12 remain PARTIAL and are carried as 24 and 25.

Findings 14 to 38:

| # | Severity | Status | Evidence |
|---|---|---|---|
| 14 | major | CLOSED | §3.1 row AC-F8-1 (`:112`) untouched by v1.4. |
| 15 | major | CLOSED | `TC-MIG-027` untouched by v1.4. |
| 16 | minor | PARTIAL | Test-plan half closed. Spec half open, spec unchanged: Summary (`chg-GH-375-spec.md:44`), G-2 (`:78`), OQ-4 (`:389`), glossary (`:530-531`). |
| 17 | minor | CLOSED | `:115`, `:141`; `TC-MIG-022` (`:259`, `:495`). |
| 18 | minor | CLOSED | `TC-MIG-040` (`:1075`), §3.6 (`:223`). |
| 19 | minor | PARTIAL | Case half closed. AC-F6-1's When-clause ("every verdict", `chg-GH-375-spec.md:473`) is unchanged. |
| 20 | minor | CLOSED | `TC-MIG-024` arms 5 to 7 untouched by v1.4. |
| 21 | minor | CLOSED | `TC-MIG-025` arms 3 to 5 (`:586-588`, `:593-595`); arm 4's parenthetical is the v1.4 correction and agrees with AC-F8-1. `TC-MIG-026` (`:626`). |
| 22 | minor | CLOSED | §7 (`:1276`). |
| 23 | minor | CLOSED | Spec v1.2. |
| 24 | nit | OPEN | Spec `:428`, `:488`, `:642`; no pm-notes entry. |
| 25 | nit | OPEN | Spec `:438`, `:447`; test plan `:192`, `:547`, `:969`. |
| 26 | nit | OPEN | Spec `:416`. |
| 27 | nit | PARTIAL | Test-plan half closed. Spec half open: Appendix A (`:548`), glossary (`:528`). |
| 28 | major | CLOSED | Closed in iteration 4; `TC-MIG-030` (`:748-762`) untouched by v1.4. |
| 29 | minor | CLOSED | `:101`, `:107`, `:115`; index `:259`, `:264`. |
| 30 | minor | CLOSED | Binding is v1.2 (`:26`, `:64`). |
| 31 | minor | PARTIAL | Test-plan half closed. Spec half open: §21 (`chg-GH-375-spec.md:503`), §4.1 (`:101`). |
| 32 | nit | PARTIAL | Test-plan half now fully closed: the fixture is declared (`:816`), the hook clause is a precondition (`:581`), and the false line-count fix is replaced by the two-line carrier wording (`:827`, `:831`, `:594`). Spec half open: F-3 (`chg-GH-375-spec.md:139`). |
| 33 | nit | OPEN | Spec NFR-5 (`:322`), DM-4 (`:277`), §4.1 (`:91`, `:94`). |
| 34 | nit | OPEN | TDR-0087 summary (`:8`), `doc/decisions/00-index.md:265-283`; "specification v1.1" still in the record. |
| 35 | nit | CLOSED | `TC-MIG-040` (`:1075`), §3.6 (`:223`), P-17 (`:183`). |
| 36 | nit | CLOSED | §7 (`:1276`). |
| 37 | major | CLOSED | Part 1. |
| 38 | nit | CLOSED | §3 paragraph (`:88`) matches the §3.1 rows mechanically. |

Result: 15 CLOSED (14, 15, 17, 18, 20, 21, 22, 23, 28, 29, 30, 35, 36, 37, 38), 5 PARTIAL (16, 19, 27, 31, 32), 5 OPEN (24, 25, 26, 33, 34). Every major is closed. Each open part is a spec-side or record-side wording item of minor or nit severity; none asserts an outcome, and none is reopened by v1.4.

## Verified Without Finding

- Ticket: loaded from the tracker; state, label, milestone and title match the spec's front matter, and the ticket has not changed since before the change folder was created. Its five required behaviours and four ACs each have a row in spec Appendix B (`chg-GH-375-spec.md:563-573`), which this pass confirmed and did not re-litigate. The scope ruling is respected (DOD-8, `TC-MIG-041` from a synthetic replica).
- Plan: unchanged since iteration 3 (commit 1820712a5); valid and ready for development; 46 distinct paths, with no `packages/cli/src/index.ts` and no `output/serialize.ts`. The carrier is still outside every phase, and the summary text that must stay on one line is inside phases 1 and 2.
- Decision capture: finding 37 was resolved by aligning the test with the delivered carrier, so no decision is needed. A one-line refusal diagnostic would change the CLI-wide carrier; it would need a decision record and a plan scope it does not have, and nothing in the artifacts asks for it. No `needs_human_input` item surfaced.
- Ledger: the v1.4 test plan was written at 10:01:57Z, `test_planning` was completed at 10:02:25Z, and both were committed at 10:03:19Z (784a96dee), after the v1.3 commit (09:41:03Z). The reopen is recorded in order, and pm-notes carries the iteration-4 entry.
- System spec: no page under `doc/spec/**` differs from `main-tools` on this branch. `feature-provider-engine.md:220` says "one `provider.migrate.refused` refusal", which counts identities, not lines, and does not conflict with v1.4.

## Scope Ruling

Respected. The reference host's 9 skipped / 0 admitted outcome is evidence (DOD-8, `TC-MIG-041`). No finding rests on it.

## Next Remediation

- None blocking. Delivery is unblocked: `specification`, `test_planning` and `delivery_planning` have no blocker.
- Optional, if the spec is opened for another reason: the spec halves of 16, 19, 25, 26, 27, 31, 32 and 33, the record labels of 34, and nit 39 in the test plan.
- On the re-run cap: this is iteration 5, past the cap of about three. It ran at the PM's bounded choice because iteration 4 closed one blocker and found a new one, which is not the stalemate the cap names. It ends in READY, so no escalation is needed. For the record, both remediation-introduced blockers (28 and 37) would have been caught by executing the delivered composition before committing the revision; this pass executed it, and that is the check to keep for any further diagnostic-shape oracle.

## Advisories (non-blocking)

- A1 to A6 of iterations 2 and 4 stand: the delivered golden pair's digests are not pinned in `TC-MIG-035`; the decision-critic's REWORK text is not persisted; plan phase 2's summary does not name the per-source `migrate sources:` line; `TC-MIG-042` scans for the bare literal `yes`; the changeset's phase-4 placement against `changeset-precheck.ts`; and the three symlink-arm residuals of A6.
- A7 (identity wording), narrowed. The `TC-MIG-032` expected outcome no longer places the dotted code in the summary text. Two sentences still say "the identity" without naming its home: step 4 (`:822`, "the total-refusal summary's membership: the identity string") and the note at `:830`. Read against the same case's expected outcome, the identity has exactly two asserted homes, `error.code` and the brand-prefixed line, and the summary names it in words (`provider migrate legacy refused (…)`, the form spec §16.1's example uses). Satisfiable either way, because the summary text is inside plan scope. No action needed before delivery.
- A8 (reading the refusal summary in the new arms), new. In human mode the summary is the payload of the one `summary:` line; under `--json` the same string is `error.summary`. The delivered tests read `result.error?.summary` (P-10, P-34). The refusal golden `tests/fixtures/provider/golden/migrate-refusal.txt` (phase 3 scope, §6.3 `:1229`, "the total-refusal summary") should hold that string with normalised paths, not raw stderr, whose first line carries the brand binary name.

## Residual Risks (advisory only)

None of these blocks delivery or fails a facet.

1. Spec-side wording of minor severity (16, 19, 27, 31): four places describe the partial verdict, the credential scan's "every verdict", the count arms and the cap metric without the qualifier the ACs carry. The ACs are right and the test plan restates the ACs, so a correct delivery is not at risk; a reader of the spec's prose alone could be misled.
2. Spec-side wording of nit severity (24, 25, 26, 32, 33) and the record labels of 34: the decision record's split state, the registry signature and value-shape message, the contracts row, F-3's "diagnostic", the NFR-5 and DM-4 wording, and "specification v1.1" inside TDR-0087. Phase 7's doc-syncer sweep and the phase 1 landing of TDR-0087 are the natural places to clear them.
3. A1 to A8 above: delivery-review items, not readiness gaps.
4. The two-line carrier is now the pinned oracle in `TC-MIG-032`. A later change to `packages/cli/src/index.ts` or `output/serialize.ts` that alters the failure diagnostic would turn this oracle red; that is the intended signal, and such a change needs its own decision and scope.

## Gate Decision

**READY.** Finding 37 is CLOSED. The v1.4 edits introduced no new blocker. All ten facets pass, no pause flag exists, and the only new finding is a nit. The `dor_check` gate is satisfied for GH-375 and delivery may start.
