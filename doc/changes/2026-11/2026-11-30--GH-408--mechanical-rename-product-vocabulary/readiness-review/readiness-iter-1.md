# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-408
Date: 2026-11-30
Pause Required: no

Reviewer: @readiness-reviewer (independent of @spec-writer, @test-plan-writer, @plan-writer).
Inputs read: GH-408 body and the three owner comments (comments supersede the body); `chg-GH-408-spec.md` v1.0; `chg-GH-408-test-plan.md` v1.0; `chg-GH-408-plan.yaml` (5 phases); `chg-GH-408-pm-notes.yaml`; ODR-0007 v1.2 (Proposed) and ODR-0006; `doc/guides/definition-of-ready.md`, `definition-of-done.md`; `.ai/rules/typescript.md`, `testing-strategy.md`; `AGENTS.md`; delivered code and tests where a claim needed verification. No prior readiness record exists for this change.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: FAIL

Counts: 14 findings (0 critical, 3 major, 8 minor, 3 nit). Findings 1 to 3 block the gate.

## What was verified and holds (not taken on faith)

- Plan scope: 374 declared paths = 349 existing at HEAD + 25 new; no path in two phases. Of the 114 `.ts` files carrying a bare `projectKey`/`repoKey`/`groupKey` token, 113 are in phase 2; the one outside (`tests/structure/delivery-vocabulary.test.ts:208`) pins ODR-0006 text that is not edited, so it needs no edit.
- Governed prose set (83 files, 44 with a noun or "the product" hit after front matter, fences, code spans and URLs are excluded): every hit-bearing file is declared in phase 3, except `CLAUDE.md`, a tracked symlink (mode 120000) to `AGENTS.md`. The 16 agents and 4 skills declared under `.ados-claude/` are exactly the generated files whose `.opencode` source carries a hit (25 agents and 20 skills are generated in total).
- Delivered truth the spec rests on: `--project` is declared on exactly `board`, `projects`, `queue`, `status` (plus `edge.ts`/`entrypoint.ts` plumbing); `--project-root` lives in `commands/config.ts` and `edge.ts`; `input.value.rejected` is the delivered refusal for `--flat` with `--project` (`commands/projects.ts:168`); exactly three `delivery.projects.*` ids exist; headers read `CLONE/ROOT/STATE/DAEMON/HANDOVER`, `KEY/ROOT/...`, `PRODUCT/REPOSITORY/TRACKER/STATE/HEALTH/DAEMON`; the naming baseline has five entries at base `22b15d31`; `.changeset/config.json` fixes the five-package group; Bun 1.4.4 and pnpm 10.18.3 as the test plan states; `BrandIdentity` has 12 fields.
- Artifact counts are accurate: 32 ACs, 43 TCs in 18 families, 12 capabilities, 10 NFRs, 9 risks, 12 decisions, 4 open questions, 8 owner-acceptance items (spec section 12 mirrors the record's list).
- At HEAD (b5de754f4): `bun test tests/checks/decision-record.test.ts` 12 pass; `new-code-naming` OK over 2601 files; `forbidden-literals` OK, 0 violations with ODR-0007 committed. The ODR-0007 index and register rows are present at HEAD (landed in c65411fca).
- The adjacent lane: `origin/main-tools` is one commit ahead (#419, already merged); its 11 new `.ts` files carry no bare token, so the planned rebase does not widen the fence.
- Owner resume constraint (no hardcoded product or binary name): carried by spec NG-5, the plan header and TC-BRAND-001/002; no artifact introduces a product-name literal (`forbidden-literals` is green with the record committed).
- Ticket traceability: every ticket item (body 1 to 8, comment 1 additions, comment 2 items 9 to 11, comment 3's `scripts/install.sh`) is owned by a spec AC (Appendix B), every spec AC has at least one TC, and the plan assigns every AC to a phase. No orphan AC. Choices beyond the ticket (`--enable-repository-local-config`, `products.local.yaml`, `clones.v1`/`products.v1`, `delivery.products.local.v1`, the downgrade residual) are disclosed on the owner-acceptance list.
- The one-phase code rename (phase 2) is justified: the in-memory rename is atomic at the type level through `contracts/projects.ts`, the CLI `edge.ts`/`entrypoint.ts`/`production.ts`/`help.ts` and `adapters/src/file/projects-config.ts` (which carries both the declaration read and the layer literal), so any split leaves a boundary red or a file in two phases.

## Ruling on AC-3's scope (whole-tree proof limited to `.ts`/`.tsx` under `packages/`, `tests/`, `scripts/checks/`)

Defensible; not a gap. Outside the three roots the bare tokens occur in exactly four tracked non-document files, and each is a persisted-name definition rather than a code identifier the AC targets:

- `scripts/lib/dispatch-authority.sh:110`: a `sed` that reads the persisted `"projectKey"` field of the marker (the name this change freezes).
- `scripts/.tests/test-dispatch-bash-fallback.sh:81` and `scripts/.tests/test-engine-first-shell-parity.sh:74`: fixtures that write an old-id marker with the persisted field.
- `scripts/build-binary.ts` is the only `.ts` outside the roots and carries no token. `tools/`, `.github/`, root configs and `*.tsx` carry none.

Residual, disclosed in the plan header but not in the spec: the shell identifiers `project_key` (`dispatch-authority.sh:110`) and `require_project_root()` (`scripts/install.sh:692`) keep the noun. They are not bare tokens, so they are outside AC-3's letter. See finding 7.

## Findings

1. [major] cross_artifact_consistency, ac_quality, spec_completeness — `chg-GH-408-spec.md`#F-5, DM-6, AC-F5-1..AC-F5-4 (vs F-4, DM-5); ODR-0007#DC-1 row "group member locators" vs DC-5/DC-6
   Gap: The new local declaration `products.local.yaml` / `delivery.products.local.v1` is defined for `productKey` only. Its member locator is undefined. The delivered member shape is `root` or `repoKey` (`packages/core/src/contracts/projects.ts:334-338`). The spec maps `groupKey` to `productKey` for operator files but is silent on the member `repoKey`, while the new `products.v1` payload uses member `cloneKey`. ODR-0007 DC-1 treats "group member locators" as a persisted `repoKey` field that stays. Read literally, a new live document would mix `productKey` with `repoKey`, which contradicts G-1 and F-1 ("`cloneKey` ... on every new surface"). Also undefined: a document carrying both `productKey` and `groupKey` (which wins, or `projects.config-invalid`), and the channel of the "warning names the ignored legacy path" (AC-F5-3, Flow 5). The result envelope has no `warnings[]` and the `projects`/`repos` commands have no stderr diagnostic, so the warning is untestable as written and could leak into a byte-frozen alias payload. No TC covers any of this.
   Suggested remediation target phase: specification
   Suggested fix: State the member-locator contract for both schema ids at both paths (recommended: `cloneKey` is the live spelling, legacy `repoKey` accepted and mapped at the same single boundary, both present is `projects.config-invalid`), the `productKey`+`groupKey` conflict rule, and the warning channel (a stderr diagnostic at exit 0; never in `products.v1`, `project-groups.v1` or `projects.v1`). Add AC-F5-5/AC-F5-6 and the matching TCs in `local-product-declaration.test.ts`. Because this touches ODR-0007 DC-1, route the one-line record clarification through @decision-advisor.

2. [major] plan_doc_update_coverage, plan_coverage, spec_completeness — `chg-GH-408-plan.yaml`#phases[id=5].scope.files and `chg-GH-408-spec.md`#F-7 last sentence, AC-F7-2, section 4.1
   Gap: The spec says the broader spec, reference, overview and planning pages "are reconciled by the change", and the plan says phase 5 reconciles "every remaining current-truth page". Owner items 9 and 10 and comment 1 ("the word 'project' appears ... only as 'Jira project'"; "about 45 lines in guides, spec and README") make that sweep a requirement. Measured with the scan's own exclusions, 67 current-truth pages carry the adopter's own "project" or a tool-meaning "the product" and are declared in no phase, among them pages carrying the owner's verbatim named reads: `doc/spec/features/feature-milestone-governance.md:48,99,143,146,158,237` ("the project's existing milestone set", "the project's tracker instructions"), `feature-document-templates.md:55,180` (same), `feature-bootstrapper.md` ("ADOS project inception", 15 reads), `feature-commit-primitive.md` (7), `feature-pm-notes-lint-and-phase-transitions.md` (6), `feature-decision-making.md:97` ("Project-local instructions"), `doc/overview/README.md` (7), `doc/documentation-handbook.md` ("Project Inception", 5), and the public `README.md:25-26,40-41,108,159,170` ("Project Inception", "Project Onboarding", "current project", "in your project"), which the owner named for the sweep. No AC or KPI covers these pages (AC-F7-2 names help, reference pages and guides; the KPI row is scoped to the governed surfaces), and "verified by the reference-page audit" names no check that reads prose. Delivery would stop on the plan's own "needed path outside the declared phase scope" trigger.
   Suggested remediation target phase: delivery_planning
   Suggested fix: (specification) Add an AC and KPI for the broader current-truth pages (`doc/spec/**`, `doc/overview/**`, `doc/planning/**` current-truth pages, root `README.md`, `doc/documentation-handbook.md`): repository/product nouns, no tool-meaning "the product", verified by a recorded scan with the same exclusions or by extending the prose scan's governed set with a shrink-only baseline. (delivery_planning) Re-measure the inventory with the scan's exclusions and declare it in phase 5; name the disposition of `doc/planning/concepts/**` and `doc/inception/**` (history or current truth). (test_planning) Add the verification TC.

3. [major] dod_defined — `chg-GH-408-spec.md` (no Definition of Done statement; sections 17 and 18 only)
   Gap: The spec defines no DoD; the word never appears. The repository rule is that every change writes a testable DoD into its spec, traceable to its ACs (`doc/guides/definition-of-done.md:42-46`). "Done" is also ambiguous where it matters: the broader-page sweep has no done condition (finding 2), the member-locator contract is open (finding 1), and whether ODR-0007's acceptance is inside Done is stated only in the plan's escalation trigger. The plan's phase-5 release obligations are the de-facto DoD, in the wrong artifact.
   Suggested remediation target phase: specification
   Suggested fix: Add a "Definition of Done" statement traceable to the ACs: all 32 (or more, after findings 1 and 2) ACs green through their TCs; NFR-1..NFR-10 verified by the named TCs; the head proof recorded with its allow-list; `pnpm check` green with the prose scan wired; the five-package changeset present; `.ados-claude` fresh; ODR-0007 `Proposed` with acceptance and the owner-acceptance items outside Done, at the pull request; the broader-page reconciliation recorded; PR targeting `main-tools` with green CI.

4. [minor] ac_quality — `chg-GH-408-spec.md`#F-7, F-9, AC-F7-1, AC-F9-1; `chg-GH-408-test-plan.md`#TC-PROSE-001, TC-PROSCAN-001
   Gap: The pass condition "zero unlisted retired-noun occurrences" has no matcher. Undefined: case sensitivity ("Project"), the plural (`projects` is both a verb and a retained alias), hyphen boundaries (the owner's "project-specific" and "project-generated" must hit), camel compounds in plain prose (`doc/guides/unified-change-convention-tracker-agnostic-specification.md:54` writes `projectKey` for the Jira project key), what a "quoted historical title" is (the current guide titles "Project Inception" could be kept under it), how prose is extracted from `scripts/install.sh` (the spec says "help text and comments"; the file also carries the identifier `require_project_root()`), and whether the `CLAUDE.md` symlink is deduplicated.
   Suggested remediation target phase: specification
   Suggested fix: Define the matcher (case-insensitive whole word, hyphen and space are boundaries, camel compounds are not the noun), the shell rule (comment lines and usage heredoc bodies only), "quoted historical title" (a title in quotation marks citing its record or ticket), and symlink deduplication; mirror the definitions in TC-PROSCAN-001/002 as planted-violation cases.

5. [minor] spec_completeness, decision_capture — `chg-GH-408-spec.md`#F-8, AC-F8-1, section 12 owner-acceptance list; ODR-0007#DC-10 item 2
   Gap: (a) The whole-tree proof matches bare tokens only (the delivered `findTokenLines` delimits on identifier characters), so compound identifiers for the clone identity (`projectKeyFor`, exported from `packages/core/src/app/index.ts:396`; `repoKeyOf` in `adapters/src/file/workspace-scan.ts`; `repoKeys` in `cli/src/production.ts:6662`; `resolveProjectScope`) are neither required to be renamed nor detectable when left behind. "Mechanical rename" has an undefined boundary. (b) The retired-noun-segment rule for code goes beyond owner item 11 (which names three identifiers for code and the noun for prose) and is not on the owner-acceptance list; it also refuses legitimate tracker-word identifiers such as `jiraProjectKey`.
   Suggested remediation target phase: specification
   Suggested fix: State the disposition of compound identifiers (rename under F-1, with a non-bare grep reported as change evidence, or defer with a count), add the segment rule to the owner-acceptance list, and exempt the tracker's own words (`jiraProject`, `githubProject`) from the segment rule.

6. [minor] decision_capture — `chg-GH-408-spec.md`#AC-F8-1, section 12; ODR-0007#C-4, DC-10
   Gap: The narrowing of the owner's AC-3 ("no source file") to `.ts`/`.tsx` under three roots is a record decision that is not on the owner-acceptance list, and the spec does not state it as a reading with its evidence. The reading itself holds (see the ruling above).
   Suggested remediation target phase: specification
   Suggested fix: Add one sentence to F-8 naming the four files outside the proof and why they are persisted-name definitions, and add the narrowing to the owner-acceptance list. Optional, only if the owner wants the noun gone from shell identifiers: rename `project_key` and `require_project_root()` (would need `scripts/lib/dispatch-authority.sh` declared in phase 3).

7. [minor] test_traceability — `chg-GH-408-test-plan.md`#TC-ODR-001, TC-FLAGS-004, TC-COMPAT-001, section 7.1
   Gap: (a) TC-ODR-001's automated arm is vacuous for ODR-0007: `tests/checks/decision-record.test.ts` iterates a fixed list of four records (`GH335_RECORDS`) and does not read ODR-0007, its index row or its register row; the plan's phase-1 exit cites it as the proof. (b) TC-FLAGS-004 asserts `board --product` is "refused" without the identity or exit code (`input.value.rejected` is the only `input.*` identity and the one `edge.ts` uses for undeclared input). (c) TC-COMPAT-001 is a cross-suite claim with no concrete step for `--project-root`.
   Suggested remediation target phase: test_planning
   Suggested fix: Instruct the suite extension (ODR-0007 in the record list: index row, register row, `Proposed`, null date, `links.supersedes` = ODR-0003, ODR-0004, TDR-0074; the four earlier records unedited with no `superseded_by`); assert the identity and exit code in TC-FLAGS-004; give TC-COMPAT-001 a `--project-root` step.

8. [minor] cross_artifact_consistency — `chg-GH-408-test-plan.md`#section 7.2 (vocabulary row; changeset row), front matter `implementation_plan`
   Gap: (a) The test plan says `delivery-vocabulary.test.ts`, `daemon-vocabulary.test.ts` and `credential-vocabulary-invariants.test.ts` are edited to "unfreeze the four 'until GH-408' named exceptions"; the plan declares them "re-verify only, never edited". The plan is right for `delivery-vocabulary.test.ts` (it pins ODR-0006 text, which is not edited; its only GH-408 reference is in the record). (b) TC-HYGIENE-001 marks `tests/structure/changeset-additivity.test.ts` "Existing - Update"; the suite pins existing changesets by digest and only requires an addition, so no edit is needed and the file is in no phase. (c) `implementation_plan: null` is stale now that the plan exists.
   Suggested remediation target phase: test_planning
   Suggested fix: Correct the two rows to "No Change (re-verify)" except `vocabulary-conformance.test.ts` (phase 3), and set the plan link.

9. [minor] ac_quality, plan executability — `chg-GH-408-spec.md`#AC-F8-1, NFR-4, RSK-6; `chg-GH-408-plan.yaml`#phases[id=4](a),(b)
   Gap: `entries[]` serves both as the post-base fence exemption and as the whole-tree allow-list. After the rename every module and suite that pins a frozen name must be an entry (alias renderers, persistence boundaries, the fixtures and the suites that assert persisted names), so the allow-list may reach dozens of paths. "Zero occurrences outside the allow-list" then proves little unless the entries are classified and counted. No expectation, bound or reason category is stated, and the stale-entry rule is defined only in a TC step ("matches no file").
   Suggested remediation target phase: specification
   Suggested fix: Require each entry's reason to name one category (fence-self, alias-renderer, persistence-boundary, persisted-name-pin), define "stale" as "entry path not on the governed surface or carrying none of the three tokens", and have the head-proof pm-notes entry record the count per category.

10. [minor] spec_completeness — `chg-GH-408-spec.md`#F-7, section 7.2 (silent), section 12
   Gap: The adopter's own "project" also lives on adopter-facing surfaces the spec neither sweeps nor disposes of: `doc/templates/**` (at least 25 files; `doc/templates/change-spec-template.md:14,33` says "the project's tracker instructions", the template every change spec is written from; `doc/templates/project-prd-template.md`), `.ai/agent/pm-instructions.md:22,69`, `decision-instructions.md:8,12`, `code-review-instructions.md:10` (agent-loaded instructions, outside the `.ai/rules/**` governed set), and `.opencode/README.md`. Silent omission; not in scope and not in the out-of-scope list.
   Suggested remediation target phase: specification
   Suggested fix: Decide and state: sweep the `.ai/agent/**` files and `doc/templates/**` prose (add to the phase-3 or phase-5 inventory), or list them under Out of Scope with a reason and on the owner-acceptance list.

11. [minor] decision_capture — `doc/decisions/ODR-0007-mechanical-rename-product-vocabulary.md`#Context bullet 5, DC-2/DC-5/DC-9/TDR-0074 table "(N2)", "(N3)", "(N4)", "(N7)", Revision History
   Gap: (a) The FACT on order cites the superseded body order ("after #404, #405, #407, #402, #410") while the owner's 2026-11-27 comment supersedes it; the spec has it right. (b) "(N2)", "(N3)", "(N4)", "(N7)" point at a note list that is not in the record. (c) The v1.1 row promises "the re-challenge verdict is appended after it runs"; no such section exists (the v1.2 row carries it).
   Suggested remediation target phase: specification
   Suggested fix: Through @decision-advisor: restate the order fact, replace the N-references with "listed for owner acceptance", and drop or honour the appended-verdict sentence.

12. [nit] artifact hygiene — `chg-GH-408-plan.yaml`#phases[1,2,5].summary, phases[id=1] comment
   Gap: The commit primitive caps a subject at 72 characters and appends an ellipsis. With the 15-character `type(GH-408): ` prefix, summaries 1 (86), 2 (82) and 5 (73) are truncated; the planning commit's own subject already reads "...and pre-change…". The phase-1 comment says the index and register rows exist "at base"; they landed in c65411fca, not at the merge-base.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Shorten the three summaries to 57 characters or fewer; say "at delivery start (c65411fca)".

13. [nit] artifact hygiene — `chg-GH-408-plan.yaml`#phases[id=3].scope.files
   Gap: `.opencode/agent/test-plan-writer.md` and `doc/guides/engine-first-operations.md` are declared but carry no prose hit, against the plan's own rule that such files "are not declared". Harmless (no edit lands).
   Suggested remediation target phase: delivery_planning
   Suggested fix: Drop the two paths, or keep them with a one-line reason.

14. [nit] artifact hygiene — `chg-GH-408-pm-notes.yaml`#title
   Gap: The pm-notes title omits "and" ("repos to clones, the two meanings") where the ticket and spec titles read "repos to clones, and the two meanings".
   Suggested remediation target phase: specification
   Suggested fix: Copy the ticket title verbatim.

## Answers to the requested challenges

1. Ticket traceability: complete. Every ticket item and both AC sets are owned; no orphan AC; choices beyond the ticket are disclosed. The gap is in depth, not ownership (findings 1, 2, 10).
2. Contract precision: the alias boundary (success and error objects, field order, delivered runtime text), the schema-id new-write/legacy-read behaviour, the flag-refusal identity and the four-command `--project` set are precise and match delivered code. The local declaration's precedence is decidable; its member locator, the `productKey`+`groupKey` conflict and the warning channel are not (finding 1). The scan matchers are underspecified (finding 4).
3. Plan executability: phases are disjoint and complete for code (113/114 token-bearing files, all governed prose hits, the changeset, the 16+4 generated plugin files, the three decision-record paths). Phase 2 can end green under the delivered one-token fence; phase 4 re-points it. The single code phase is justified. Phase 5 cannot complete as declared (finding 2).
4. Owner resume constraint: carried by all three artifacts; no artifact introduces a product or binary name literal; `forbidden-literals` is green with the record committed.
5. AC-3 interpretation: defensible, not a gap; make it explicit and owner-visible (ruling above, finding 6).
6. Enforcement realism: closable. The head scan is a permanent current-tree invariant (consistent with `testing-strategy.md:55`), its allow-list is file-existence-based so pre-base entries do not defeat the post-base fence, neither scan governs its own baseline or registry, and the plugin freshness job is in phase 3's exit and NFR-9. Residuals: allow-list breadth (finding 9), matcher definitions (finding 4), the tracker-word false positive (finding 5).
7. Risk and governance: ODR-0007 is `Proposed` with the acceptance list visible, earlier records are unedited (the branch changed only the plan, the pm-notes and the record), the flag rename, `products.local.yaml`, `clones.v1`/`products.v1` and the downgrade residual are disclosed. No owner decision blocks delivery; the `products.yaml` to `products.local.yaml` departure is delegated to the record by the ticket and listed for acceptance, so no pause is required. Record hygiene: finding 11.
8. Artifact hygiene: front matter, milestone equality, ID uniqueness and document histories are consistent; no implementation task list in the spec; no fabricated counts or paths (82 referenced paths resolve except the seven declared new). Nits: findings 12 to 14.

## Reopen

- `specification`: findings 1, 3, 4, 5, 6, 10, 11 (root cause of 1 and 2).
- `delivery_planning`: findings 2, 12, 13.
- `test_planning`: findings 1 (new TCs), 2 (verification TC), 7, 8.
