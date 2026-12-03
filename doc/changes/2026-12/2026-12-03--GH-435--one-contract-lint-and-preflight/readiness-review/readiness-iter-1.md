# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-435
Date: 2026-12-03
Pause Required: no

Reviewed: `chg-GH-435-spec.md` v1.3, `chg-GH-435-test-plan.md` v1.2, `chg-GH-435-plan.yaml` v1.1, `chg-GH-435-pm-notes.yaml`, the ticket `juliusz-cwiakalski/agentic-delivery-os#435` (no comments), the design pack rows named in the brief, and the tree at HEAD `81b720387` (product base `aaf901ca6`). No prior readiness record exists. `jaiship plan validate GH-435` reads `verdict=valid`, `readyForDevelopment=true`.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Counts: 2 critical, 8 major, 15 minor, 3 nit (28 findings).

## Findings

1. [critical] system_spec_consistency — spec §8.2 EVT-GATE-RUN (L232–236), F-5 (L147), AC-F4-6 (L454), AC-F5-7 (L466), DM-5 (L246), §8.5 (L264), Appendix D (L664); test plan §2 (L61), §3.2 (L166), TC-LINT-006 (L1261), TC-PREFLIGHT-007 (L1564), TC-EVT-003 (L2634); plan phases 6 (L1003–1005) and 8 (L1181–1184, L1309)
   Gap: `gate.run` is declared "the delivered capsule kind" that "adds no kind and no alias". It is not delivered: `packages/core/src/contracts/capsule.ts` L45–59 closes the vocabulary at thirteen kinds, the gate kind is `gate.outcome` (writer `verify`, payload `gateSet`/`headSha`/`gates`), and `gate.run` occurs zero times under `packages/`, `scripts/`, `tests/`, `doc/spec/`. It exists only in the design pack (`03-schemas.md` L184), whose own rule (L172–173) makes a new kind an envelope version bump; the pack's examples already carry `delivery.capsule.event.v3`. AC-F4-6 and AC-F5-7 therefore require an append the delivered runtime refuses while forbidding the kind that would allow it, EVT-GATE-RUN's payload is the pack's and not a delivered key set, and no phase declares `capsule.ts`.
   Suggested remediation target phase: specification (then test_planning and delivery_planning follow)
   Suggested fix: decide one path and name the same kind in all four artifacts: (a) record both runs as the delivered `gate.outcome` through the `verify` writer's non-gating producer port and rewrite EVT-GATE-RUN, DM-5, Appendix D, AC-F4-6, AC-F5-7 to the delivered payload; (b) add `gate.run` as an envelope bump, which withdraws "adds no kind": then declare `capsule.ts`, `tests/structure/event-additivity-inventory.test.ts`, the capsule fixtures and the "thirteen kinds" statements in scope, drop TC-EVT-003's "no new kind", and route the envelope-version decision to `@decision-advisor`; or (c) defer the run record to T5 and delete EVT-GATE-RUN.

2. [critical] spec_completeness — spec §17.12 AC-G1-1 (L529), G-10 (L82), §8.5 (L260), §16 "Commit primitive | Consumed" (L393); test plan TC-DOD-001 (L2903), §10 (L3177)
   Gap: the ticket's first Done-when, "A new change can be delivered with one contract, through the existing lifecycle", has no AC: AC-G1-1 restates the Goal ("three documents become one") and TC-DOD-001 asserts static mechanics. The delivered commit primitive stages untracked files only inside a scope declared by `chg-<ref>-plan.yaml` (`feature-commit-primitive.md` L25, L51, L95: with no plan the scope is `plan-absent`, the change folder only; `packages/adapters/src/file/plan-artifact.ts` is the scope reader). `phase` (`phase.ts` L400), `lint plan`, the ceremony tier (`doc/guides/ceremony-runner.md` L248) and dod_check's "every declared plan phase complete" also read the plan artifact. Nothing in the spec or the plan makes the contract's `work` paths a declared scope, so a contract-only change that adds a file cannot be committed through the primitive and every later change runs degraded. The Done-when is unachievable as specified.
   Suggested remediation target phase: specification
   Suggested fix: add an AC, a TC and a plan phase for the bridge: the commit primitive's and `phase complete`'s phase-centric scope source resolves the contract's declared `work` paths when no plan artifact exists, with the envelope disclosure named, proven end to end in a temporary repository by a contract-only synthetic change that adds a file and completes `specification`, `test_planning`, `delivery_planning` and `delivery`; state in §8.5 what `lint plan`, the ceremony tier and dod_check read for such a change. Narrowing the Done-when to a post-merge observation instead is an owner-stated scope change and must be put to the owner.

3. [major] plan_code_area_coverage — plan phases 2, 3, 4, 6, 7, 8 (`scope.files`)
   Gap: two production registration surfaces are declared by no phase. (i) `packages/cli/src/edge.ts`: `composeProgram` registers each family explicitly (`commands.state = createStateCommandDefinition(options.state)` L6068–6071; the options type L4658–4659); without an entry `selectPromptRequiredProgram` throws `prompt-required command "contract" is not composed`. GH-434 declared this file in its phases 4 and 5. (ii) `packages/core/src/index.ts`: an explicit root barrel (`} from "./domain/index.js"` L1505; `acquireChangeLock` L916, `runChangeWrite` L1402); `packages/core/package.json` exports no `./domain` subpath and the CLI imports domain symbols from `@delivery-os/core` (`commands/state.ts` L17–18). GH-434 edited it in six phases. Phase 2 names "the two barrels" only.
   Suggested remediation target phase: delivery_planning
   Suggested fix: declare `packages/cli/src/edge.ts` in phases 4 and 8 and `packages/core/src/index.ts` in every phase that exports a new core symbol consumed by the CLI or an adapter (2, 3, 4, 6, 7, 8); add both to discovery inventory (d).

4. [major] plan_code_area_coverage — plan phases 4 and 8 (`scope.files`; header inventory (a) "8 bound pages") and phase 12
   Gap: live carriers outside the discovery greps. (i) `tests/structure/vocabulary-conformance.test.ts` L226 pins `commandPages` at 48; `doc/planning/oss-tooling/milestones/m*/commands/*.md` holds 48 today, so the pin moves to 49 in phase 4 and 50 in phase 8 (GH-434 met it as a phase 13 remediation). (ii) `scripts/checks/forbidden-literals.registry.json` `registered`: `forbidden-literals.ts` L989–990 fails "unregistered user-facing doc absent at corpusBaseline" for any new file under `doc/`, and `listRepoFiles` (L709–713) includes untracked files, so phase 4's own verify line goes red until `contract.md` is registered (GH-434's `state.md` and `decisions.md` are registered at L76–77); the registry is declared in phase 12 only. (iii) `doc/00-index.md` L47 "thirty-four-family prompt-required set" is a `required` phrase for that page in `tests/checks/doc-conformance.test.ts` L1672–1684: a ninth bound page, missed because the grep matches digits and "thirty-fourth" but not the spelled-out form. (iv) `tests/structure/cli-edge-seam.test.ts` L614–652 holds an exact list of command modules that reference `humanText` (GH-434 added `decisions.ts` and `state.ts` to it); the plan classifies the suite "run, not edited" by file name.
   Suggested remediation target phase: delivery_planning
   Suggested fix: declare all four paths in phases 4 and 8 (the registry also in 12); move `commandPages` to 49 then 50 with the two pages named; register each M6 page in the phase that adds it; move `doc/00-index.md` L47 to thirty-five, then thirty-six; re-classify `cli-edge-seam.test.ts` by content once the new command modules' renderer use is known.

5. [major] spec_completeness — spec DM-2 (L243), Appendix B (L636); ticket Scope; design pack decision 55 (`14-review-decisions.md` L799–802; schema enum `coder`, `doc-syncer`, `acceptance-author`)
   Gap: the ticket scope item "an optional `executor` on a phase" appears in the spec only as prose in two data-model rows. No AC defines it (default `coder`, the closed enum, refusal of an unknown role), the test plan mentions `executor` zero times, and no plan phase names it.
   Suggested remediation target phase: specification
   Suggested fix: add an AC with its TC (the three values accepted, the absent default, a planted unknown executor refused) and name it in phase 2's ownership and scope.

6. [major] ac_quality — spec F-2 (L144), AC-F2-6 (L432), Appendix F `change.role.forbidden` (L694); test plan TC-CLI-006 (L874); plan phase 3 (`packages/core/src/contracts/change.ts`)
   Gap: AC-F2-6 refuses "a write to `proofs` from a role other than the author", but nothing defines how a role reaches `contract set`, `add` or `revise`. The family grammar has no role input; the delivered `CHANGE_WRITER_ROLES` is `["pm", "owner", "coder"]` (`change.ts` L250) with no author role; the transaction's step 8 refuses only an undeclared role, with `change.schema.invalid` (`feature-change-write-transaction.md` L60); and roles are fixed per command path today (`blockers.ts` L467, L583). TC-CLI-006 injects "a role fixture" with no CLI input, so the case is not executable as a CLI behaviour.
   Suggested remediation target phase: specification
   Suggested fix: define the role channel (a flag or a composition fact bound to the invoking seat), extend `CHANGE_WRITER_ROLES` with the two author roles under an explicit AC, keep an undeclared role on `change.schema.invalid` and a declared role without section rights on `change.role.forbidden`, and reconcile the role statement of `feature-change-write-transaction.md` in phase 12.

7. [major] decision_capture — spec DM-1 (L242), AC-F1-1 (L412), F-9 (L151), AC-F9-5 (L502)
   Gap: the delivered rule is a required field whose value is the tracker milestone title verbatim, equal to the pm-notes milestone (`feature-milestone-governance.md` L158; `.opencode/agents/spec-writer.md` L85–88; pm-instructions "Every `change` ticket is created with a milestone"; PDR-0005, status Proposed, makes the milestone a join key across four surfaces). The spec moves the carrier to `contract-author.md` and changes the rule to "optional" and "free-text" with no DEC, weakening a delivered governance rule that `tests/checks/milestone-artifacts.test.ts` and `milestone-prompts.test.ts` still assert.
   Suggested remediation target phase: specification
   Suggested fix: keep the delivered rule on the contract (required, verbatim title, equal to the pm-notes value, the existing `none` exemption) in DM-1, AC-F1-1, AC-F9-5 and TC-INV-005; or record the weakening as a DEC with its rationale and route a PDR-0005 amendment to `@decision-advisor`. Reconcile `feature-milestone-governance.md` in phase 12 with whichever rule is chosen.

8. [major] cross_artifact_consistency — plan phase 2 comment (L507–509) and exit criterion (L592); spec AC-F1-10 (L421); test plan TC-EXAMPLES-001..003
   Gap: the plan exits on "0 renumbered, 0 dropped of 28 and 82". Measured on the tree: the small example has 19 distinct `id:` values (21 prefix tokens including two cited suite names), the large example 62 (72 tokens). The line counts 222 and 515 are right; the identifier counts are not, the design pack states neither, and the test plan derives the sets from `identifier-ledger.json` without a number, so the exit criterion contradicts the ledger the test will build.
   Suggested remediation target phase: delivery_planning
   Suggested fix: state the measured counts (19 and 62 distinct `id:` values) or defer to the counts recorded in `identifier-ledger.json`, and name the counting rule.

9. [major] spec_completeness — spec DM-4 (L245), DM-5 (L246), F-4 (L146), F-5 (L147), AC-F2-6 (L432), AC-F5-1 (L460), AC-F5-6 (L465), AC-F5-7 (L466)
   Gap: DM-4 calls the finding record "delivered". No finding record, `RFIND` store or `review finding add` exists under `packages/**` (zero hits); the register row's home is "the change's event log" (`id-prefix-register.yaml` L487–490), but the delivered v2 capsule has no `review.finding` kind and the pack assigns typed findings to T4 (`17-roadmap.md` L24). "Mints a mechanical `RFIND-`" and "recorded as a finding of category `contract`" therefore have no home, while the same ACs demand "zero bytes" and "no finding file"; "minted once" and `contract revise --finding RFIND-<nn>` cite nothing stored.
   Suggested remediation target phase: specification
   Suggested fix: state the T2 contract plainly: the allocator returns a deterministic mechanical `RFIND-` in the command envelope, a miss writes no artifact, and the durable finding record and its event are T4's (a non-goal); or, if T2 needs a durable home, define the store, its ACs and the plan scope. Reword DM-4 to the record shape T4 stores.

10. [major] plan_doc_update_coverage — plan phase 12 (`scope.files`, L1783–1825)
    Gap: current-truth documents that present the three-document shape as current are not declared: `doc/documentation-handbook.md` (L193–195, L286–287), `doc/guides/definition-of-ready.md` (L28: the DoR inputs), `doc/guides/definition-of-done.md` (L26), `doc/guides/ceremony-runner.md` (L248), `doc/planning/oss-tooling/milestones/m1/commands/plan.md` (the `plan` family reference), the root `README.md` (L174, L255–257, L265: the agent team and the manual flow, linking to the command definitions this change deletes), and the templates `doc/templates/change-spec-template.md`, `test-plan-template.md`, `implementation-plan-template.md`, whose disposition after the writers retire is unstated (`milestone-artifacts.test.ts` L15 reads the first). Discovery (b) omits the repository root, so `README.md` is invisible to the inventory.
    Suggested remediation target phase: delivery_planning (the templates' disposition: specification)
    Suggested fix: add the pages to phase 12 or record per file why they are not-live; add the repository root to discovery (b); state in the spec whether the three templates retire with their writers or stay as the compatibility reader's legacy-shape reference.

11. [minor] cross_artifact_consistency — test plan L50, L2534, L3063 against plan phase 12
    Gap: TC-DOCS-002 is said to execute in "plan phase 10"; the plan owns it in phase 12, and its step 5 ("asserting the plan phase order") is not an executable behaviour.
    Suggested remediation target phase: test_planning
    Suggested fix: cite phase 12 and assert the commit content only.

12. [minor] cross_artifact_consistency — plan phase 1 exit criterion (L459)
    Gap: "DOMAIN_KINDS is unchanged at 33 kinds": the array holds 32; the 33 at `tests/structure/event-additivity-inventory.test.ts` L101 counts distinct `ERROR_TABLE` kinds including `fallback`.
    Suggested remediation target phase: delivery_planning
    Suggested fix: "unchanged at 32 entries (the 33-kind pin includes `fallback`)".

13. [minor] cross_artifact_consistency — plan header (L46–47)
    Gap: "`.opencode/opencode-github-copilot.jsonc`, 25 model-literal rows": the document binds 22 agents.
    Suggested remediation target phase: delivery_planning
    Suggested fix: 22 rows (21 after the change).

14. [minor] plan_code_area_coverage — plan CLASSIFIED NOT-LIVE list
    Gap: `doc/planning/concepts/memory-autonomy-and-visibility.md` L108–110 names the three writers and is neither declared nor classified; it lies outside the prompt-conformance scan roots (`.opencode/agents`, `.opencode/commands`).
    Suggested remediation target phase: delivery_planning
    Suggested fix: classify it as imported concept material, or reconcile it in phase 12.

15. [minor] cross_artifact_consistency — test plan TC-INV-005 command (L2216, L3054) against plan escalation trigger (L348) and test plan §6 (L2970)
    Gap: the command runs `git add -A .ados-claude/` in the live index; the plan forbids a hand `git add` and §6 says the live repository is never mutated. The form mirrors the CI job and is sound only on a clean checkout.
    Suggested remediation target phase: test_planning
    Suggested fix: use a temporary index (`GIT_INDEX_FILE`) or an unstaged diff for the local run; keep the CI form as the job's own.

16. [minor] test_traceability — test plan TC-INV-004 (L2168) step 1, §8.1 RSK-8
    Gap: the intermediate 35-family state cannot be asserted by a suite committed after phase 8; only the final 36 state exists in the tree.
    Suggested remediation target phase: test_planning
    Suggested fix: take the intermediate state as phase 4's boundary evidence (recorded in pm-notes) and have TC-INV-004 assert the final state and the two-step movement from history or a synthetic list.

17. [minor] ac_quality — test plan TC-NFR-006 (L2833) steps 1–3 against §8.3 OQ-6
    Gap: "assert p95 ≤" fails on a slow host while OQ-6 says a slower host "names its observed value": fail or record is undefined for a wall-clock bound in CI.
    Suggested remediation target phase: test_planning
    Suggested fix: choose one, name the reference runner, and state the breach policy.

18. [minor] cross_artifact_consistency — plan OWNERSHIP LEDGER (L258–261)
    Gap: AC-G1-14 is owned by phase 1 while its two deferral rows are proven by TC-LINT-007 in phase 6, contrary to the ledger's own "last named component" rule.
    Suggested remediation target phase: delivery_planning
    Suggested fix: move AC-G1-14 to phase 6 (per-phase AC sums 0 and 7), or split the verified-empty clause into phase 6.

19. [minor] cross_artifact_consistency — spec §14 OQ-1..6 against test plan §8.3 OQ-1..8
    Gap: the same change-local identifiers denote different questions (spec OQ-2 is the egress allowlist; test plan and pm-notes OQ-2 is the `docs: none` judgment).
    Suggested remediation target phase: test_planning
    Suggested fix: renumber the test plan's rows in a distinct series or cite the spec's IDs.

20. [minor] dod_defined — spec AC-G1-2 (L530), §4.1, checklist (L748)
    Gap: dod_check verifies that all ACs are met, but AC-G1-2 is by construction unmet at DoD and the spec neither states its exclusion nor where the post-merge observation closes; the checklist still reads "AC-G1-1 through AC-G1-12" (there are 14).
    Suggested remediation target phase: specification
    Suggested fix: state "the 75 in-change ACs pass; AC-G1-2 is recorded as an observation in a named record and closed by a named mechanism"; correct the checklist.

21. [minor] decision_capture — spec NG-11 (L122), §7.2; plan phase 10 (`scripts/uninstall.sh`)
    Gap: NG-11 names the installer only. Because the uninstaller's name lists follow the shipped inventory (pinned by `scripts/.tests/test-uninstall.sh` L529–534), a full uninstall will no longer remove the six retired files from a host.
    Suggested remediation target phase: specification
    Suggested fix: name the uninstaller consequence in NG-11 so the follow-up proposed to the owner covers both.

22. [minor] ac_quality — spec F-11 (L153), AC-F11-1 (L519) against G-8 (L80) and F-2 (L144)
    Gap: "The PM writes a light card" against "the contract author is the one author" and "only the author may write `proofs`": who "the author" is in the light-card case is undefined.
    Suggested remediation target phase: specification
    Suggested fix: define "author" as the role recorded on the change's first write, or state that the PM invokes the contract author.

23. [minor] plan_code_area_coverage — plan phases 5, 6, 7, 9 (`verify`)
    Gap: each edits `packages/cli/src/**` (phase 7 an adapter) but runs only `tests/behaviour tests/checks` plus selected files, while the suites that pin those modules live in `tests/structure` (`lint-surface.test.ts` L139, `state-scope.test.ts`, `cli-edge-seam.test.ts`); phases 4, 8 and 10 run all three layers.
    Suggested remediation target phase: delivery_planning
    Suggested fix: run `bun test tests/structure` in every phase that edits `packages/**`.

24. [minor] plan_coverage — plan phase 12 `dependsOn: [9, 10, 11]` (L1781) against phase 11 exit criteria (L1697) and the lifecycle order
    Gap: phase 12 must land before `phase complete system_spec_update` (lifecycle 7) but depends on phase 11, whose exit requires the review verdict (lifecycle 8).
    Suggested remediation target phase: delivery_planning
    Suggested fix: drop 11 from phase 12's `dependsOn`, or move the review-verdict criterion to a phase that runs after lifecycle 7.

25. [minor] ac_quality — spec AC-F8-2 (L491)
    Gap: the set of "tool-written files" is defined only in plan phase 9, which marks delivered audit surfaces (`chg-<ref>-open-items.yaml`, `events.jsonl`, `candidates/*.yaml`) `-diff` besides the contract and the examples; collapsing the event log in review is a review-surface decision the AC does not state.
    Suggested remediation target phase: specification
    Suggested fix: enumerate the marked shapes in the AC and justify marking the capsule log.

26. [nit] ac_quality — spec AC-F1-10 (L421)
    Gap: "moves from 222 lines toward the decision's target of about 100" has no pass or fail bound; TC-EXAMPLES-003 records a number only.
    Suggested remediation target phase: specification
    Suggested fix: state that only the measured record is asserted, or give a bound.

27. [nit] cross_artifact_consistency — test plan §7 (L3028, L3063)
    Gap: TC-LINT-008 and TC-DOCS-002 carry status "Existing – Update" while their files are new (`edit: add` in the plan).
    Suggested remediation target phase: test_planning
    Suggested fix: "To Implement".

28. [nit] ac_quality — spec §17.12 (AC-G1-3..AC-G1-11)
    Gap: the roll-up ACs restate other ACs and trace to the same TCs; they are ticket traceability, not independently testable criteria.
    Suggested remediation target phase: specification
    Suggested fix: label them as traceability rows so the ledger does not count them twice.

## Ownership arithmetic (verified mechanically)
Every one of the 76 ACs and every one of the 80 TCs is named by exactly one phase; no AC or TC is orphaned or doubly owned. Per-phase AC sums 1+12+6+15+2+6+3+14+4+7+0+6+0 = 76; TC sums 1+12+6+18+1+7+4+17+4+5+0+5+0 = 80. Declared entries 332 files (255 unique) and 16 folders (14 unique), 348 and 269 as stated; 59 shared paths as stated. Every one of the 247 paths named in verify lines exists at base or is a declared new file. The only ledger defect is finding 18.

## Load-bearing tree facts
Verified true:
- `PROMPT_REQUIRED_COMMANDS` holds 34 families with `sync` last; the `sync` comment reads "thirty-second and last" (stale, as the plan says). `tests/fixtures/metrics/mounting.ts` carries `MOUNTED_FAMILIES` (34), `PINNING_FILES` (17) and `NON_COUNT_RESIDUAL`. `tests/fixtures/entrypoint/alias-baseline.json` is byte-compared by four suites (`provider-alias-baseline`, `entrypoint-two-bins`, `identity-override`, `artifact-identity`); only the first two read the help cell, so the plan's two-file edit set is right. `capturedFrom` is `8a1f77ad…` as phase 4's exit criterion states.
- `.opencode/agents/` holds 25 definitions and `.opencode/commands/` 20. `.jaiship/config.yaml` declares `delivery` and `paid` with 25 seats each including the three writers; the DM-9 seat facts (models, pacing class, capability) are exactly as the plan states. `.opencode/opencode.jsonc` binds 25 agents, each to `{env:OC_JAISHIP_AGENT_*_MODEL}`. `.opencode/opencode-github-copilot.jsonc` is a third binding document with model literals, excluded from `DISCOVERED_CONFIGURATIONS` (`harness-seat-binding-invariant.test.ts` L173).
- `packages/core/src/contracts/error-table.ts` holds nine `change.*` rows and no `change.role.forbidden`; the sync check prints `entries=186 documented=186`; the delivered-rows floor is 185, the allowlist 76 (76 two-segment codes counted), `BASELINE_ROWS.length + 152` at the three cited lines.
- `doc/planning/concepts/id-prefix-register.yaml` holds `scan.contracts: []` (L259) and `tests/checks/id-prefix-register.test.ts` L298 pins that emptiness; the 27-row and 26-baseline pins hold; all twelve allocator prefixes hold exactly one row.
- No `.gitattributes`, no `schemas/` directory, no `contract`, `preflight`, `lint-change`, `command-policy` or `change-migrate` module; `state.ts` exposes `repair` only (L150).
- The classified not-live `25` candidates are correctly excluded by content: every undeclared 25-hit (eight lines in six files) is named and is a repository count, a budget figure, a false-positive-row count, a synthetic list or milliseconds. The 30 live literal carriers, the 10 generated plugin files, the 16 pages and guides and the 3 recorded-data or synthetic hits match the grep exactly, and every live roster pin carries `25` at the cited line. `seat-binding-hostile-env.test.ts` L93 reads 29 today, so the plan's 28 is the post-change value.
- Phase 10 declares the three `/write-*` deletions, `write-contract.md`, `tests/checks/milestone-prompts.test.ts` (reads `spec-writer.md` at L18, L182 and L213; it fails inside its cases, not at module load), `.opencode/commands/plan-change.md` as a required edit (nine mentions), and the inventory surfaces.
- Phase 13's exit criterion is `pnpm test` and `pnpm check` over the whole repository, delegated to `@runner`.

Found false:
- Phase 2's "28 and 82" unique identifiers (finding 8): 19 and 62 distinct `id:` values.
- Phase 1's "DOMAIN_KINDS … 33 kinds" (finding 12): 32.
- The header's "25 model-literal rows" in the Copilot binding document (finding 13): 22.
- "`gate.run`, the delivered capsule kind" (finding 1): not delivered; the gate kind is `gate.outcome`.
- DM-4's "delivered finding record" (finding 9): not delivered.
- The 43-carrier prompt-required family is complete for count and tail pins, but the "8 bound pages" omit `doc/00-index.md` and the inventory misses the carriers of finding 4.

## Decision routing
- `change`: NG-11 and the uninstaller consequence (finding 21), the light-card author (finding 22), the `RFIND-` T2 contract (finding 9).
- `system` / precedent-setting: the capsule envelope decision if finding 1 is resolved by a kind addition; the milestone rule if it is weakened rather than kept (PDR-0005 amendment). Route both to `@decision-advisor`.
- `needs_human_input`: none that blocks. Two paths would need the owner if chosen instead of the fixes above: narrowing the ticket's first Done-when to a post-merge observation, and weakening the milestone rule.
- D1 (`/write-*` retirement), D2 (the milestone carrier) and D4 (NG-11) are adequately closed at change scope: the ticket and the owner-answered design pack fix them, and the spec records each as an AC and a DEC. No record under `doc/decisions/**` is required for D1 or D2 as specified.

## Next remediation target phases
1. specification: findings 1, 2, 5, 6, 7, 9, 20, 21, 22, 25, 26, 28.
2. test_planning: findings 11, 15, 16, 17, 19, 27, and the re-trace of every TC touched by the specification changes.
3. delivery_planning: findings 3, 4, 8, 10, 12, 13, 14, 18, 23, 24.
