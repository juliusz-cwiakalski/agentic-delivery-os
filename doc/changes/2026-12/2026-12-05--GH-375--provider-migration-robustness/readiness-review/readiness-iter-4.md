# Readiness Review Iteration 4

Verdict: NOT_READY
Work Item: GH-375
Date: 2026-12-05
Pause Required: no

Reviewer: `@readiness-reviewer` (independent of `@spec-writer`, `@test-plan-writer`, `@plan-writer`).
Scope: the bounded pass the PM asked for after iteration 3. Two questions only: is finding 28 closed, and did the v1.3 edits introduce a new blocker. Closed iteration-1 findings are not re-litigated.
Inputs: spec v1.2 (18 ACs; unchanged since iteration 3, commit 5564f4f44), test plan v1.3 (28 cases; commit 3ed704e27, working tree clean), plan (`delivery.plan.v1`; unchanged; re-validated here with `jaiship plan validate GH-375 --json`: `valid`, `readyForDevelopment: true`), pm-notes, TDR-0087 (untracked), ticket GH-375 loaded from the tracker (`gh issue view 375`: OPEN, label `change`, milestone `M4: Jaiship-native delivery`, title equal to the spec's), `doc/spec/**`, and source read only. The delivered parser, mapper and CLI were executed on a scratch tree under `tmp/tmpdir` to verify the fixture and carrier claims; the scratch was removed. No artifact and no source file was edited; this record is the only write.
Prior readiness records: `readiness-iter-1.md`, `readiness-iter-2.md`, `readiness-iter-3.md`. Numbering continues; new findings start at 37.

**Result.** Finding 28 is **CLOSED**. The v1.3 edits introduced **one new blocker (37)**, of the same class as 28 and in the same artifact: the sole owner of an acceptance criterion asserts an outcome a correct implementation cannot produce inside the plan's scope. Every other v1.3 hunk verified clean.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 1 major (blocking), 1 nit new. The two failed facets share one root cause, finding 37. Prior findings: 13 CLOSED, 5 PARTIAL, 5 OPEN, all minor or nit.

Reading of the facets (unchanged from iterations 2 and 3): a facet fails when an artifact cannot hold as written, meaning an AC or a case that is false for an input its own Given admits, or two artifacts that demand opposite outcomes for one input. Under-coverage and wording drift that need no contract decision are minor and do not fail a facet.

## Part 1: Finding 28

**CLOSED.** Evidence:

- `TC-MIG-030` (`chg-GH-375-test-plan.md:748-750`, `:762`, `:771`) now names `GITHUB_ACCESS_TOKEN` (suffix `_ACCESS_TOKEN`) in the admitted source and `ZAI_API_KEY` (suffix `_API_KEY`) in the skipped one. Both are members of the delivered `PROVIDER_MIGRATE_CREDENTIAL_SUFFIXES` (`packages/core/src/provider/migrate.ts:37-45`).
- Executed against the delivered parser and mapper, with the `admitted-creds.sh` content exactly as line 749 declares it: `credentialShaped: true`, reference `github`, `mapped` carries `{name: "GITHUB_ACCESS_TOKEN", target: "provider.credentials.github.sourceKey"}`, the proposal carries `credentials.github.sourceKey = {style: "literal", name: "GITHUB_ACCESS_TOKEN"}`, and the canary value is neither retained in any assignment nor present in the rendered proposal. The Clean expectation at `:762` and step 5 at `:758` state exactly that. The same name and target are already a delivered arm (`tests/behaviour/provider-migrate.test.ts:475`, `:500`).
- The skipped source's refusal carries the construct reason and its line only; the canary is absent from the summary. The total-refusal arm's `unmapped.sh` builds `mapped: []` and `unmapped: ["ADOS_HOOK_AGENT"]`, so that arm is `no-mappable-source` as written.
- `GH_TOKEN` has zero occurrences in the test plan. The remaining hits are history: the iteration-3 entries in pm-notes (`chg-GH-375-pm-notes.yaml:138-139`, `:149`) and `readiness-iter-3.md`.
- An identifier sweep of the test plan finds exactly two credential-looking names, both inside the seven suffixes. No credential-shaped identifier appears in the spec, the plan, pm-notes or TDR-0087.

## Part 2: The v1.3 Edits

The whole v1.2 to v1.3 diff was read (52 insertions, 43 deletions), not only the revision log.

| Check asked for | Result |
|---|---|
| Symlink arm non-vacuous on the real scratch filesystem | **Yes.** Arms 5 to 7 run on a real `symlinkSync` through the counting wrapper (`:543`, `:558-559`, `:1211`, `:1241`, `:1255`). The delivered reader follows symlinks (it uses only `exists`, `size`, `readText`, `readDirectory`; no `lstat`), so the target's content is read at the constructed path and the oracle at `:558` holds. The alias problem finding 31 named is gone. Residuals are advisory A6. |
| The 18 AC rows match spec §17 | **Yes.** 18 rows on each side, same identifiers, compared row by row. Finding 29's links are in place: `TC-MIG-035` under AC-F2-1, `TC-MIG-027` under AC-F4-1, `TC-MIG-022` under AC-NFR7-1. |
| 28 cases, index = details = automation, no orphans | **Yes.** Mechanically: 28 index rows, 28 detail headings, 28 automation rows, contiguous `TC-MIG-016`..`043`. Every §3.1 row names only cases whose index coverage lists that AC, and vice versa. Each case is owned by exactly one plan phase (11 + 10 + 6 + 1). |
| Clean and partial expectations agree with AC-F2-1 and AC-F2-2 | **Yes.** `TC-MIG-019`, `TC-MIG-020`, `TC-MIG-031` and the clean and partial arms of `TC-MIG-032`. |
| Total-refusal expectations agree with AC-F2-3 and AC-F8-1 | **Yes, except one oracle.** Membership of the summary, no proposal, no `data`, no report, exit 1: `TC-MIG-021`, `022`, `025`, `026`, `040`, `041` agree. The diagnostic line count in `TC-MIG-032` does not (finding 37). |
| `TC-MIG-027` fixtures agree with DEC-3 | **Yes.** Unchanged by v1.3; table classes re-verified by execution: the two window names, `ADOS_ZAI_BUFFER_SECONDS` and `ADOS_ZAI_MAX_SLEEP_LOOPS` are table integers, `ADOS_HOOK_AGENT` is table-unmapped. A is clean at 64, B is `no-mappable-source` at 65, C is partial, D is `no-mappable-source` naming both count skips. |
| AC-F1-3, `TC-MIG-042` and plan ownership unchanged | **Yes.** No hunk in `TC-MIG-042`; the spec and the plan are unchanged; the disclosure is phase 1's mapper scope and `mapping-disclosure.ts` is phase 3 scope. |

## Findings

37. [major, blocking] test_traceability (also system_spec_consistency) — test-plan `TC-MIG-032` Expected Outcome, Total refusal (`chg-GH-375-test-plan.md:827`) and Notes (`:831`); `TC-MIG-025` arm 4 (`:594`); revision log 1.3 (`:1333`). Against: the delivered diagnostic carrier `packages/cli/src/index.ts:614-620` (`diagnosticFor`) and `packages/cli/src/output/serialize.ts:89-114` (`writeOutput`); system spec `doc/spec/features/feature-result-contract.md:88`; spec AC-F8-1 (`chg-GH-375-spec.md:475`) and §8.5 (`:291`); plan phase 2 scope (`chg-GH-375-plan.yaml:58-62`)
    Gap: v1.3 requires that on a total refusal "the diagnostic stream carries **exactly one line**, the single refusal summary", makes "a second diagnostic line in refusal mode" a failing mutant, and says AC-F8-1 "permits no second diagnostic line". The delivered CLI writes every failure diagnostic through one carrier: `<binary>: <code>`, then `summary: <summary>`, on stderr, in human mode and under `--json` alike. Executed on a scratch tree with the delivered composition: stderr is `jaiship: provider.migrate.refused` and `summary: provider migrate legacy refused (…)`, two non-empty lines in both modes, exit 1. That carrier is in no plan phase's scope, the system spec requires the brand prefix ("Failure diagnostics are prefixed with the brand binary name"), 33 delivered test files assert a `summary:` diagnostic together with stderr capture, and a handler has no in-scope way to suppress the first line (`outcome.message` is set only for invocation failures, `index.ts:440-444`). The sole owner of AC-F8-1 therefore asserts an outcome a correct implementation cannot produce inside the declared scope, and names the system-spec-compliant output as a failure. AC-F8-1 itself asks for "only the single refusal summary", says nothing about line counts, and is satisfied by the delivered two-line rendering (one identity line, one summary line, no report lines). v1.2 carried no line-count claim.
    Provenance, for the record: the iteration-3 suggested fix for finding 32 ("assert … that the diagnostic stream is exactly one line in both modes") was itself wrong against the delivered carrier. It was written without executing the carrier. v1.3 implemented it faithfully; the author did what the gate asked.
    Suggested remediation target phase: test_planning
    Suggested fix (wording verified against the executed carrier): in `TC-MIG-032`, "human stdout carries no proposal; the diagnostic stream is the delivered failure diagnostic and nothing else, the brand-prefixed identity line `<binary>: provider.migrate.refused` and exactly one `summary:` line, in human mode and under `--json` alike; `--json` stdout carries only the error envelope and never `data`". Assert the identity as `error.code` on the envelope and as the brand-prefixed line; the `summary:` line carries the reason, the paths, the reasons, the lines and the all-unmapped names. In the Notes: "or, in refusal mode, a `migrate …` line family or a second `summary:` line fails by name". In `TC-MIG-025` arm 4: replace "(AC-F8-1 permits no second diagnostic line)" with "(AC-F8-1 permits no report line family beside the single summary)". No change to the spec or the plan. A one-line diagnostic for migrate would be a change to the CLI-wide carrier; it needs a decision and a plan scope it does not have.

38. [nit] test_traceability — test-plan §3 Coverage Overview (`:88`) vs the §3.1 rows (`:101`, `:102`, `:107`, `:115`)
    Gap: the descriptive paragraph still says "`AC-NFR7-1` by four (`TC-MIG-035`, `TC-MIG-036`, `TC-MIG-038`, `TC-MIG-040`)" and "Every other criterion has one owning case". After v1.3, `AC-NFR7-1` has five owners (`TC-MIG-022` added) and `AC-F2-1`, `AC-F2-2` and `AC-F4-1` have two each. The rows and the index are the traceability and they are consistent; this paragraph was not swept.
    Suggested remediation target phase: test_planning
    Suggested fix: mechanical; restate the counts from the §3.1 rows in the same pass as 37.

## Prior Findings Re-Checked

Iteration 2 (14 to 27):

| # | Severity | Status | Evidence |
|---|---|---|---|
| 14 | major | CLOSED | §3.1 row AC-F8-1 (`:112`) scopes the line families and `data.report` to clean and partial verdicts and the total refusal to the single summary. |
| 15 | major | CLOSED | Re-verified; see `TC-MIG-027` in Part 2. |
| 16 | minor | PARTIAL | Test-plan half closed (`:102`). Spec half open, spec unchanged: Summary (`chg-GH-375-spec.md:44`), G-2 (`:78`), OQ-4 (`:389`), glossary (`:530-531`). |
| 17 | minor | CLOSED | `:115`, `:141`; `TC-MIG-022` Related IDs (`:472`), index (`:259`), notes (`:495`). |
| 18 | minor | CLOSED | No "sources exist" phrase remains; §3.6 (`:223`), `TC-MIG-040` (`:1075`). |
| 19 | minor | PARTIAL | Case half closed (`:754-756`). AC-F6-1's When-clause ("every verdict", `chg-GH-375-spec.md:473`) is unchanged. |
| 20 | minor | CLOSED | `TC-MIG-024` arms 5 to 7 (`:543`, `:550-552`, `:558-559`). |
| 21 | minor | CLOSED | `TC-MIG-025` arms 3 to 5 (`:586-588`, `:593-595`); `TC-MIG-026` (`:626`). |
| 22 | minor | CLOSED | §7 (`:1276`). The changeset advisory stands. |
| 23 | minor | CLOSED | Spec v1.2. |
| 24 | nit | OPEN | Spec `:428`, `:488`, `:642`; no pm-notes entry. |
| 25 | nit | OPEN | Spec `:438`, `:447`; test plan `:192`, `:547`, `:969`. |
| 26 | nit | OPEN | Spec `:416`. |
| 27 | nit | PARTIAL | Test-plan half closed: `TC-MIG-043` (`:1163-1164`), `TC-MIG-017` (`:328`), AC-NFR1-1 row (`:114`), §2 (`:79`). Spec half open: Appendix A (`:548`), glossary (`:528`). |

Iteration 3 (28 to 36):

| # | Severity | Status | Evidence |
|---|---|---|---|
| 28 | major | CLOSED | Part 1. |
| 29 | minor | CLOSED | `:101`, `:107`, `:115`; index `:259`, `:264`. |
| 30 | minor | CLOSED | Binding is v1.2 (`:26`, `:64`); the rows are restated from the ACs. |
| 31 | minor | PARTIAL | Test-plan half closed: real scratch (`:543`, `:1211`, `:1241`, `:1255`), unique-name precondition (`:542`), split oracle (`:558`, `:564`). Spec half open: §21 (`chg-GH-375-spec.md:503`) and the §4.1 metric (`:101`) still lack the "constructed path" qualifier that NFR-8 and A-6 carry. |
| 32 | nit | PARTIAL | Fixture declared (`:816`); the hook clause is a precondition (`:581`). The line-count fix is false as written (37). Spec half (F-3, `chg-GH-375-spec.md:139`) open. |
| 33 | nit | OPEN | Spec NFR-5 (`:322`), DM-4 (`:277`), §4.1 (`:91`, `:94`). |
| 34 | nit | OPEN | TDR-0087 summary (`:8`) and `doc/decisions/00-index.md:273`; "specification v1.1" at TDR `:31`, `:112`, `:213`, `:234`, `:458`, `:513`. |
| 35 | nit | CLOSED | `TC-MIG-040` (`:1075`), §3.6 (`:223`), P-17 (`:183`). |
| 36 | nit | CLOSED | §7 (`:1276`). |

Result: 13 CLOSED (14, 15, 17, 18, 20, 21, 22, 23, 28, 29, 30, 35, 36), 5 PARTIAL (16, 19, 27, 31, 32), 5 OPEN (24, 25, 26, 33, 34). None of the open parts blocks: each is a spec-side or record-side wording item of minor or nit severity, and the spec was not reopened after iteration 2.

## Verified Without Finding

- Ticket: loaded from the tracker; state, label, milestone and title match the spec's front matter. The scope ruling is respected (DOD-8, `TC-MIG-041` from a synthetic replica).
- Plan: unchanged since iteration 3 (commit 1820712a5); valid and ready for development; scope still 46 paths with no `packages/cli/src/index.ts` and no `output/serialize.ts`.
- Decision capture: TDR-0061 and the 2026-11 change folders are unedited against `main-tools`; TDR-0087 is untracked and in phase 1's scope, as the plan records.
- Ledger: the `test_planning` completion (09:40:08Z) is carried in the same commit as the v1.3 test plan (3ed704e27, 09:41:03Z) and follows the v1.2 commit (09:10:09Z), so the reopen is recorded in order.

## Scope Ruling

Respected. The reference host's 9 skipped / 0 admitted outcome is evidence (DOD-8, `TC-MIG-041`). No finding rests on it.

## Next Remediation

- Reopen test_planning. Blocking: 37. Same pass: 38. Both are wording in one artifact; the suggested text for 37 was checked against the executed carrier, so the next gate pass can be a text comparison.
- specification: no blocker. If opened in the same pass: the spec halves of 16, 19, 25, 26, 27, 31, 32 and 33, and the record labels of 34.
- delivery_planning: no blocker.

On the re-run cap: iteration 4 is past the cap of about three. This is not the stalemate the cap names, because finding 28 is closed and 37 is new. It is however the second blocker in a row introduced by a remediation edit (28 by the finding-19 arm split, 37 by the finding-32 fix). The choice is the PM's and the owner's: one more bounded pass after the two-phrase correction, or escalation to the human. For that pass, executing the delivered `runCli` on a scratch tree before committing v1.4 is the check that would have caught both.

## Advisories (non-blocking)

- A1 to A4 of iteration 2 stand: the delivered golden pair's digests are not pinned in `TC-MIG-035`; the decision-critic's REWORK text is not persisted; plan phase 2's summary does not name the per-source `migrate sources:` line; `TC-MIG-042` scans for the bare literal `yes`. The changeset's phase-4 placement against `changeset-precheck.ts` also stands.
- A6 (symlink arm, residual). The arm is realisable and non-vacuous against the alias problem. Three residuals for delivery review: (a) the reader sees only the facts the test injects, so if delivery adds a symlink-detecting fact to `ProviderMigrateFileSystem`, the arm's node wrapper must expose it too, or the claim at `:563` that an `lstat` check fails arms 5 or 6 holds only for facts the wrapper supplies; (b) the delivered `nodeFacts` wrapper (`tests/behaviour/provider-migrate.test.ts:73-100`) has no `size` member, so the four-member wrapper the plan describes (`:543`, `:1211`) is that wrapper extended with `size`; `statSync` follows symlinks, so the arm still holds; (c) arm 5's exit 0 needs the populated directory's other profiles to be static and inside the grammar, which the precondition at `:540` does not state.
- A7 (identity wording). "The summary contains `provider.migrate.refused`" (`:827`) and spec §16.1's "Carries `provider.migrate.refused`" (`chg-GH-375-spec.md:444`) name the dotted code where the delivered summary string carries the words (`provider migrate legacy refused (…)`). It is satisfiable and pre-existing, and iterations 1 to 3 verified it without finding. Resolving it in the same sentence as 37, by asserting `error.code` and the brand-prefixed line for the identity, removes the last place where `TC-MIG-032` could be read two ways.
