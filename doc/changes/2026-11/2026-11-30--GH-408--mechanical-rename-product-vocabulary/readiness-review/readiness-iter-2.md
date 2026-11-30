# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-408
Date: 2026-11-30
Pause Required: no

Reviewer: @readiness-reviewer (independent of @spec-writer, @test-plan-writer, @plan-writer).

## Artifacts judged

- Spec v1.2, test plan v1.2, pm-notes and ODR-0007 v1.3 as committed at HEAD `66fa3f537`. All were re-read in full; nothing was taken from the remediation summary.
- The plan was judged in two states, because another session was rewriting it while this review ran:
  - **State A**, committed at HEAD (`66fa3f537`): its own header says "Plan revision 1.1"; 494 declared paths.
  - **State B**, uncommitted working tree: header "Plan revision 1.2"; 499 declared paths; verified at 13:50:40 with sha256 prefix `b4d877050efb3370`, after three saves in two minutes (13:48:58, 13:49:54, 13:50:40). It changed again at 13:51:06 (`69d9686a85c65b82`, same size); on that read the registry of finding 1 was still undeclared. It was still being edited when this record was written.
- The facet summary and the open findings below are stated against State B, the intended gate input. Where State A differs, it is said.

## Facet Summary (State B)

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

State A additionally fails plan_doc_update_coverage and cross_artifact_consistency (the finding recorded under "Resolved in flight" below).

Counts (State B): 8 open findings (0 critical, 1 major, 2 minor, 5 nit). Finding 1 blocks the gate.
Counts (State A): 9 open findings (2 major).

## Iteration-1 disposition (verified in the files)

All 14 iteration-1 findings are resolved as asked:

- 1 (member locator, conflict, warning channel): spec F-5, DM-6, Flow 5, section 8.5, AC-F5-3, new AC-F5-5 and AC-F5-6, Appendix A and C; ODR-0007 v1.3 DC-5 "Member locators and conflict rules"; plan phase 2; TC-LOCALDECL-005/006/007.
- 2 (67 undeclared pages): every path flagged is declared. Checked under the spec's matcher with its exclusions: `README.md`, `doc/documentation-handbook.md`, `.opencode/README.md`, `doc/templates/change-spec-template.md`, `doc/templates/project-prd-template.md` and the three `.ai/agent/*.md` in phase 3; `feature-milestone-governance.md`, `feature-document-templates.md`, `feature-bootstrapper.md`, `feature-commit-primitive.md`, `feature-pm-notes-lint-and-phase-transitions.md`, `feature-decision-making.md`, `doc/overview/README.md` and `doc/overview/01-north-star.md` in phase 5.
- 3 (DoD): Appendix E, traceable to the ACs and NFRs, owner-acceptance items explicitly outside Done.
- 4 (matchers): F-7 definitions, carried into AC-F7-1 and AC-F7-4 and asserted as planted cases in TC-PROSE-004 steps 4 and 5.
- 5, 6 (compound identifiers, AC-3 scope): F-1, F-8, AC-F8-1, new AC-F8-4, NFR-4, RSK-6, owner-acceptance items 9 and 10; the plan enumerates 31 compounds in 48 files.
- 7, 8 (test plan): TC-ODR-001 extends the fixed record list; TC-FLAGS-004 asserts `input.value.rejected` at exit 1; TC-COMPAT-001 has the `--project-root` step; the section 7.2 vocabulary and changeset rows are corrected; the plan link is set.
- 9 (allow-list): four categories, per-category counts, a stale definition; AC-F8-5, TC-NAMEFENCE-005, plan phase 4(b).
- 10 (templates, `.ai/agent`, `.opencode/README.md`): 26 templates and 3 instruction files declared in phase 3 with their pin cluster.
- 11 (record hygiene): order fact restated; no `(Nn)` reference remains; Review Record added.
- 12, 13, 14 (nits): summaries are 50, 55, 57, 55 and 54 characters; `c65411fca` is named; the hitless files are dropped; the pm-notes title matches the ticket.

Residuals are folded into findings 2 to 8.

## Verification at HEAD (66fa3f537)

- `bun test tests/checks/decision-record.test.ts`: 12 pass. `new-code-naming`: OK over 2601 files. `forbidden-literals`: OK, 0 violations with ODR-0007 v1.3 committed.
- ODR-0003, ODR-0004, ODR-0006 and TDR-0074 are unedited against the merge-base; ODR-0007 is `Proposed`, `decision_date: null`, `links.supersedes` = ODR-0003, ODR-0004, TDR-0074.
- AC set: 37 ACs; every one is covered by at least one of 49 TCs in 18 families; every one is owned by a plan phase, by name or by an explicit range. No orphan AC, no orphan TC.
- Plan code areas (both states): 25 new paths; no path in two phases. Of the 114 `.ts` files carrying a bare token, 113 are in phase 2; the one outside pins unedited ODR-0006 text. Every file carrying a named compound identifier is in phase 2 except the fence-self pair (phase 4) and the scanner suite's helper (phase 3), as the plan states.

## Answers to the requested checks

1. New AC set: fully owned, covered and assigned. AC-F5-5 and AC-F5-6 (phase 2); AC-F7-4 (phase 3 edit half, phase 5 recorded sweep, phase 4 matcher cases); AC-F8-4 (phase 2, repeated at phase 4); AC-F8-5 (phase 4).
2. Re-measured broader set: State B covers every path flagged in iteration 1 and every path spec v1.2 added. Measured with the spec's matcher and exclusions: 142 hit-bearing broader-set files, 0 undeclared (4 in phase 2, 34 in phase 3, 104 in phase 5). State A leaves the five v1.2 paths undeclared (`scripts/uninstall.sh`, `scripts/deliver-ticket.sh`, `doc/tools/text-to-image.md`, `doc/quality/test-specs/test-spec-namespace-conformance.md`, `test-spec-state-layer.md`). Historical exclusions are defensible: `doc/inception/**` is dated staging (analyses, retros, open-question logs), `doc/changes/**` is change history, `doc/decisions/**` is never edited, and ODR-0007's own rows are in phase 1. Treating `doc/planning/concepts/**` as current truth, including the two dated review records and the GH-389 example, is a stated judgement and is declared.
3. Member-locator, conflict and warning contract: decidable and testable. The warning is a stderr diagnostic at exit 0; TC-LOCALDECL-007 captures stdout, payload, stderr and exit code separately and asserts no `warnings[]` member and no field drift in `products.v1`, `project-groups.v1` and `projects.v1`. A leak into those three byte-frozen payloads is closed; the guarantee should also name the other declaration consumers (finding 4).
4. Matcher: F-7, AC-F7-1, AC-F7-4 and TC-PROSE-004 agree (case-insensitive whole word; space, punctuation and hyphen are boundaries; camel compounds are not the noun; plural allowed as alias or verb; shell prose is comment lines and usage/heredoc bodies; `CLAUDE.md` scanned once; vendor noun only through a reasoned entry; `GOOGLE_PROJECT_ID` a machine token). The vendor-noun and environment-variable occurrences are real (`doc/tools/text-to-image.md:142, 144, 268`). State B's phase 4(d) carries the v1.2 cases; State A's does not.
5. Compound identifiers: consistent in substance (spec examples, the plan's 31 enumerated compounds, TC-NAMEFENCE-004's corrected consumer paths). The spec and TC say "zero unrenamed" where the plan keeps three named residue classes (finding 2).
6. DoD: testable and traceable; no owner-acceptance item is inside Done. One sequencing nit (finding 5).
7. New inconsistencies: finding 1 (predates the v1.1/v1.2 edits), findings 2 and 3, and the nits.

## Resolved in flight (not yet committed)

**Plan behind spec v1.2 (major in State A).** Spec v1.2 and test plan v1.2 widened the broader sweep to `doc/tools/**`, `doc/quality/**`, `scripts/uninstall.sh` and `scripts/deliver-ticket.sh`; State A was finalized before that widening. State B resolves it, verified at `b4d877050efb3370`: the five hit-bearing paths are declared (three in phase 3, two in phase 5); sources cite spec and test plan v1.2; the inventory is re-measured (161 hit-bearing files over 337); header arithmetic 499 = 474 + 25 matches the file (17, 238, 104, 15, 125); phase 4(d) gains the vendor-noun and screaming-snake cases; the "not renamed" sentence now reads "bash scripts ... outside the prose of `install.sh`, `uninstall.sh` and `deliver-ticket.sh`". It counts as resolved only when State B is committed.

## Findings (open in State B)

1. [major] plan_coverage, system_spec_consistency — `chg-GH-408-plan.yaml`#header "Re-verify only" and "Not renamed", tier escalation trigger 6, phases[id=2].scope.files and phases[id=2].Exit; `chg-GH-408-test-plan.md`#TC-BRAND-001, section 7.1
   Gap: The plan declares `scripts/checks/forbidden-literals.registry.json` in no phase (in either state), lists it as "re-verify only (never edited)" and "not widened", and stops on "any edit" to it. The delivered scan requires every `doc/**` file that is absent at the registry's `corpusBaseline` commit to appear in `registered` (`scripts/checks/forbidden-literals.ts`: "unregistered user-facing doc absent at corpusBaseline"; `listRepoFiles` uses `git ls-files --cached --others`, so untracked files count). Phase 2 creates `doc/planning/oss-tooling/milestones/m4/commands/clones.md` and `products.md`, and phase 2's exit runs `bun run scripts/checks/forbidden-literals.ts`: it fails on the two new pages, and the only remedy is the edit the plan forbids. Precedent: GH-412's plan declared the registry ("the new page registers in the forbidden-literals docs scope"); the m4 pages `install.md`, `loop.md`, `push.md` and `sync.md` are all registered. The registry's test seeds synthetic registries, so no test edit is needed. The artifacts agree with each other and all three contradict the delivered check.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Declare the registry in phase 2; constrain the edit to `registered` gaining exactly the two new reference pages; narrow the trigger and the "not widened" sentence to the seed set, allow-list, neutral-site and prior-namespace classes; drop the registry from the re-verify list. In test_planning (recommended, two lines): TC-BRAND-001 gains a step asserting `registered` gains exactly those two pages and the allow-list is unchanged, and its section 7.1 row reads "Existing - Update". A one-clause note in spec section 16 is optional.

2. [minor] cross_artifact_consistency — `chg-GH-408-spec.md`#AC-F8-4, NFR-4; `chg-GH-408-test-plan.md`#TC-NAMEFENCE-004 step 2; `chg-GH-408-plan.yaml`#header, phases[id=2].Exit, phases[id=4](c)
   Gap: The spec and the TC require "zero unrenamed" clone-identity or product-scope compounds; the plan's grep leaves three named residue classes by decision: `PROJECT_KEY_PATTERN` (the legacy-named twin of the exported `CLONE_KEY_PATTERN`, SUPPLEMENT shape), the fence-self pair (`scripts/checks/new-code-naming.ts` and its test, which spell `xprojectKey` and `projectKeySuffix`), and the scanner suite's exemption helper until its phase-3 rename. As written, NFR-4 cannot be read as satisfied at the same time as the plan.
   Suggested remediation target phase: specification
   Suggested fix: Add the three residue classes to AC-F8-4 and NFR-4 ("zero outside ..."), and one step to TC-NAMEFENCE-004 asserting the residue is exactly those classes. Non-blocking.

3. [minor] ac_quality — `chg-GH-408-spec.md`#F-7 (vendor-noun sentence), AC-F7-4; `chg-GH-408-test-plan.md`#TC-PROSE-004 step 4
   Gap: The vendor-noun allowance "only through a baseline entry that carries a non-empty reason" has no defined home for the broader sweep. The committed shrink-only baseline belongs to the permanent governed scan, whose stale-entry rule would fail on an entry whose path is outside the governed set; a real entry for `doc/tools/text-to-image.md:268` placed there breaks `pnpm check`, and the artifacts do not say where it goes instead.
   Suggested remediation target phase: specification
   Suggested fix: One sentence: broader-set reasoned entries are recorded in the sweep evidence (pm-notes or a run artifact under the session temp root), never in the committed baseline; or give committed entries a set marker evaluated per set. Non-blocking.

4. [nit] ac_quality — `chg-GH-408-spec.md`#AC-F5-3, AC-F5-6; `chg-GH-408-test-plan.md`#TC-LOCALDECL-005
   Gap: AC-F5-3 and AC-F5-6 both carry the both-files precedence clause; "never appears in" names the three byte-frozen payloads but not `queue list --json --product`, `status --json --product` or the MCP scope result, which also read the declaration; TC-LOCALDECL-005 lacks a member with `root` and `cloneKey` and a member with no locator.
   Suggested remediation target phase: specification
   Suggested fix: Reference AC-F5-3 from AC-F5-6; extend the guarantee to "every JSON payload and MCP result that consumes the declaration"; add the two cases to the TC.

5. [nit] dod_defined — `chg-GH-408-spec.md`#Appendix E last bullet
   Gap: "The pull request targets `main-tools` and its CI is green" is verified at `pr_creation` (phase 11), after `dod_check` (phase 10), so Done cannot hold at the gate that checks it.
   Suggested remediation target phase: specification
   Suggested fix: Done: rebased on `main-tools`, whole battery green, legacy aliases byte-identical. The PR and CI condition is a phase-11 release obligation.

6. [nit] plan hygiene — `chg-GH-408-plan.yaml`#phases[id=2].Exit; State B is uncommitted
   Gap: The phase-2 exit command still names `tests/checks/rename-drill-doc.test.ts`; the file is `tests/structure/rename-drill-doc.test.ts`. State B's other hygiene spots (source versions, header arithmetic) are corrected. State B is uncommitted and was still changing when this record was written, so this verdict attaches to fingerprint `b4d877050efb3370` only.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Correct the path; commit State B together with the finding-1 fix so the next gate runs on a committed file.

7. [nit] test plan — `chg-GH-408-test-plan.md`#section 3.1 row AC-F7-1, section 7.2 rows `allowlist-tripwire`, `exports-parity`, `prompt-conformance*`
   Gap: Three pin rows still read as conditional edits while the plan holds those suites re-verify-only (verified in iteration 1: the tripwire is a credential table, exports-parity reads export maps, prompt-conformance pins no retired noun). AC-F7-1's row omits TC-PROSE-004, where the AC's matcher clause is asserted; TC-PROSE-001 does not restate the matcher.
   Suggested remediation target phase: test_planning
   Suggested fix: Mark the three rows "No Change (re-verify)"; add TC-PROSE-004 to the AC-F7-1 row.

8. [nit] decision record — `doc/decisions/ODR-0007-mechanical-rename-product-vocabulary.md`#DC-1 table row 5
   Gap: Row 5 still lists "group member locators" among persisted `repoKey` fields that stay; DC-5's new paragraph makes `cloneKey` the live spelling for the operator-authored declaration and carves it out.
   Suggested remediation target phase: specification
   Suggested fix: Through @decision-advisor: qualify row 5 ("group member locators in legacy declarations").

## Reopen

- `delivery_planning` (required): finding 1, plus the committed State B and the path in finding 6. One plan revision clears the gate.
- `test_planning` (recommended, small): the TC-BRAND-001 step and row for finding 1, the TC-NAMEFENCE-004 step for finding 2, and finding 7.
- `specification` (optional): one-clause alignments for findings 2 and 3; nits 4, 5 and 8.

Path to READY at iteration 3: commit a plan that declares the registry registration in phase 2 with its trigger narrowed, on top of State B. No specification or test-plan change is required for that.
