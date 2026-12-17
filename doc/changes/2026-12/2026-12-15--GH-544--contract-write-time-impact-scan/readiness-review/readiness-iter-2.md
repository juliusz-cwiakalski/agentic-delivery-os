# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-544
Date: 2026-12-15
Pause Required: no

Read: targeted re-read of the delta. Contract `revision=3` (commit `03f9764fa`, round-1 bundle `sha256:a5e3fd522ff0029b17bcc599b9ed8bd48c896856e454707eecc7817faf5c591a`) → `revision=12` (bundle `sha256:8c80da71b17401e66df3457482dc21d27f84cea10141790fb7aa123f1bbe8ae3`, state `pre_code_read`). Round 2 allowed (`review rounds allowed` → `allowed=yes material_findings=2 ceiling=3`). No source or document file changed outside the change folder since the round-1 verdict (`git diff --stat 9cda1b41c HEAD -- . ':!<change folder>'` is empty), so round-1 source evidence is reused at the same revision. The delta changes scope, an interface and assumptions, so every facet was re-checked for the touched aspects only. `plan validate GH-544` → valid, `tier=full`, `readyForDevelopment=true`.

## Reproduction

Established:

- Write record (capsule seq 22–43): reopen; RFIND-06/07 accepted; writes r4 criteria, r5 facts, r6–r7 decisions, r8–r10 proofs (TC-11 allocated at r8), r11 flags, r12 `set` of goal and work; `lint change` pass at `fb510c75b` and `40af2d998`; `preflight` pass at `fb510c75b` (7 checks, 0 misses); RFIND-01..05 resolved by contract-author; contract complete.
- Structural diff of the stored contract `03f9764fa` → `HEAD`: 51 changed fields, plus the path delta — PH-02 +16 phase paths and PH-02-S01 +15, PH-02-S02 +1 (`tests/behaviour/preflight-typed-block.test.ts`), PH-03 +2 (`doc/00-index.md`, `m1/commands/lint.md`), PH-04 −10 count-pin suites and baseline, PH-04-S01 +1 (`tests/checks/doc-conformance.test.ts`). New command `cmd-preflight-typed-block` (`bun test tests/behaviour/preflight-typed-block.test.ts`, admitted).
- Stale-mention sweep of revision 12: no `scripts/`/`tools/` root claim, all ten `excluding doc/changes/**` occurrences carry the new exclusions, every `report.checks[6]`/`[7]` mention is consistent.
- `scripts/`: 54 `.ts` and 7 `.json` files of 115; 123 `tests/**` files import a `scripts/` module directly (`tests/checks/license-policy.test.ts:22` → `scripts/checks/license-audit`).
- `doc/planning/oss-tooling/milestones/m{1,2,4,6}/commands/`: 56 command reference pages, the roots `scripts/checks/help-guide-coverage.ts` requires (`PAGE_ROOT` constants, lines 16–19); `m6/commands/contract.md` was reconciled by GH-526, GH-496 and GH-437.
- Open-items store: `due` is a `PH-` phase reference (`feature-open-items-store.md:57`; `blockers add --due <PH-id>`); `blockers` admits roles pm, owner and coder; `ERROR_TABLE` carries no refusal that gates merge or closeout on an open item.
- Ticket unchanged: `updatedAt 2026-12-15T04:51:43Z`, 0 comments.

Not established: whether any digest or board surfaces a merged change's open blockers to the PM after landing (not read). No suite was run this round; the source base is unchanged and the round-1 run of `preflight-typed-block.test.ts` stands.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Resolutions verified (closed by this verdict)

- RFIND-01 — verified. `tests/behaviour/preflight-typed-block.test.ts` is declared in PH-02 and PH-02-S02 paths with the action naming `report.checks[6]` impact and `report.checks[7]` typed-block; TC-11 sits under PROOF-07; `cmd-preflight-typed-block` is cited in the PH-02 and PH-02-S02 verify lists; DEC-04's consequence states it.
- RFIND-02 — verified. `doc/00-index.md` and `doc/planning/oss-tooling/milestones/m1/commands/lint.md` are in `goal.docs`, PH-03 paths, goal and action, AC-05, VFACT-11, PROOF-12 and TC-07.
- RFIND-03 — applied as round 1 suggested and closed, but the suggestion was over-broad; the resulting defect is RFIND-08 below.
- RFIND-04 — verified in substance. DEC-06, AC-04, PROOF-13, NG-05, OQ-02, RSK-02 and PH-04-S02 name an open-items trigger and a tracker comment as the durable recording path; the residual wording is RFIND-09.
- RFIND-05 — verified. PH-02-S01 owns the documented row, the four count-bearing pages, the count-pin suites, the operator baseline and the doc-conformance count assertions, with `cmd-error-table`, `cmd-structure-error-table`, `cmd-error-table-sync`, `cmd-count-pins` and `cmd-doc` cited; PH-04 is slimmed to the page-claim assertions, the changeset and the gate; DEC-05, DEC-07 and RSK-03 agree.

RFIND-06 and RFIND-07 stay PM-accepted (settled).

## Findings

1. [material|major] spec_completeness / cross_artifact_consistency — contract#decisions DEC-01, OQ-03; #criteria AC-02; #goal scope.in, API-4; #proofs PROOF-03 (RFIND-08)
   Gap: the RFIND-03 remediation over-reached on premises that are false, withdrawing ticket scope 1 for two live classes that revision 3 scanned.
   (a) `scripts/` is dropped as a source root as "shell or extensionless", yet it holds 54 `.ts` and 7 `.json` files that the source-like extension rule already admitted, and 123 `tests/**` files import a `scripts/` module directly. The "shell or extensionless files are skipped" rule already covers the vacuous case, and DEC-01's own principle is "source files the index can parse".
   (b) `doc/planning/**` is excluded from the corpus as a "historical doc root … never reconciled", yet it holds the command reference pages `help-guide-coverage.ts` requires, that delivered changes reconcile, and that this contract's own `goal.docs` and PH-03 reconcile — including the m1 lint page RFIND-02 added. The index could therefore never report the pins RFIND-02 raised; DEC-01's why and OQ-03's question rest on false facts and contradict `goal.docs`/PH-03 in the same contract.
   Suggested remediation target: contract
   Suggested fix: restore `scripts/` as a source root (`tools/` may stay dropped), exclude only `doc/decisions/**` and `doc/inception/**` and carve `doc/planning/oss-tooling/**` out of the exclusion, make DEC-01's why and OQ-03's question truthful, and move AC-02, scope.in, API-4, PROOF-03, the PH-02-S02 and PH-03-S01 actions and the notes with it. If the PM and author prefer to keep either class out of scope, that is a conscious narrowing of ticket scope 1 and must be recorded truthfully in DEC-01 and OQ-03.

2. [useful|minor] decision_capture — contract#decisions DEC-06, OQ-02; #criteria AC-04; #proofs PROOF-13; #goal NG-05; #work PH-04-S02; #flags RSK-02 (RFIND-09)
   Gap: the trigger is worded as "an entry due after eight post-landing lanes", but the store types `due` as a `PH-` phase reference of the change and every GH-544 phase completes before landing, so the condition fits only the item's text.
   Non-material: the trigger exists and outlives the capsule (no open item gates merge; `blockers add` admits the coder role).
   Suggested remediation target: contract
   Suggested fix: word it as a blocker whose text records the trigger with `--due PH-04`, or as a dated tracker checklist item.

## Reader correction

Round-1 RFIND-03 said two of the five source roots could never yield a pin and that `doc/planning/**` is never reconciled. The first was checked against top-level files only and is false for `scripts/` (54 TypeScript sources under `scripts/checks/`); the second is false for `doc/planning/oss-tooling/**` (56 live reference pages). The author applied the suggested fix as written; RFIND-08 corrects the record.

## Decision routing

No `needs_human_input`. RFIND-08 and RFIND-09 are `change` decisions for DEC-01, DEC-06 and OQ-03; no system or precedent-setting decision needs a record under `doc/decisions/**`.

## Next

Round 2 carried a material finding, but a third round of a large change is admitted only once the goal or a decision has changed in between: `jaiship review rounds allowed GH-544 --reader pre-code-reader --round 3` answered `allowed=no` at this revision (`the third round of a large change needs the goal or a decision to have changed in between`). The PM reopens the contract state with `jaiship workflow reopen GH-544 contract --reason RFIND-08` (naming RFIND-09 beside it). Because the fix changes DEC-01 and OQ-03, the re-read is requested after that revision with the same command; round 3 is the ceiling. If the tool still refuses once the decision has changed, escalate to the human rather than looping.
