# Readiness Review Iteration 6

Verdict: READY
Work Item: GH-436
Date: 2026-12-07
Pause Required: no

Reviewed artifact set: contract `chg-GH-436-contract.yaml` revision 52 (read directly from the
YAML, not through the bounded renderer), `chg-GH-436-pm-notes.yaml`, `chg-GH-436-open-items.yaml`
revision 6 (empty), `events.jsonl` (102 events, tail inspected), the tree at HEAD `849f53100`
(clean), `.opencode/agents/coder.md`, `.opencode/commands/run-plan.md`, and the code and config
surfaces the facts name. Ticket context and the #467 split were validated in iterations 1-5; this
pass judges execution of the narrowed artifact, not the split decision.

Commands run: `jaiship lint change GH-436` → all gates pass, 0 escalations, event appended at
`849f53100`; `jaiship plan validate GH-436` → `verdict=valid`, `artifact=yaml:chg-GH-436-contract.yaml`,
`tier=full`, `readyForDevelopment=true`; `jaiship phase list GH-436` → four phases complete
(`delivery_planning` at `10:25Z`). I did not run `preflight` (it appends a command-owned event and
is not mine to author; see finding 4) and did not re-run `lint`/`preflight` for older heads.

Mechanical counts verified against the YAML: 39 criteria (AC-01..35, 37, 38, 39, 43), 40
obligations over 39 distinct criteria (AC-37 carries PROOF-37 and PROOF-38), 39 tests, 13 phases,
8 risks, 3 notes, 38 `goal.docs`, flags active `data`+`contract`, no `.github/` path anywhere in
`work`. Every AC has at least one obligation; no obligation or test is orphaned; no identifier is
duplicated; every TC path but TC-39 is declared in a phase path (intentional, DEC-28).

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

## The seam is gone (task item 1)

- No retained requirement, criterion, proof, test, phase criterion or note references the retired
  identifiers. `AC-36`, `PROOF-36`, `TC-36`, `AC-42`, `PROOF-43` exist nowhere. The only mentions
  of those identifiers are the two retirement sentences themselves
  (`chg-GH-436-contract.yaml:242` DEC-26, `:252-253` DEC-32) and `VFACT-32`'s general reading of
  the classification rule, which describes the pack, not this change.
- No path under `tests/acceptance/` is declared by any phase, and `tests/acceptance/` does not
  exist in the tree. `grep -c "\.github/"` over the whole `work` section is 0.
- `PH-01` is executable as a plain first phase: `dependsOn: []`, `handover.required: false`, no
  `executor`, and its first step is an implementation step (`PH-01-S02`, `:371`) that declares the
  six contract modules, followed by the envelope v3 and its writers, the error row plus
  `contextFor`, the concurrency rehearsal, and `pnpm build`. No step needs a pre-delivery act.
- The retained A6 claim in DEC-32 (bundles, brief, step events and fold, handovers, derived commit,
  finding life cycle, `state apply`, workflow family, admission pre-flight, memory-map row,
  host-local telemetry, read-surface fixes, retirement with ODR-0008) matches `scope.in`
  (`:50-60`) on every item but the two read-surface fixes (finding 1).

## Retained scope is complete and provable (task item 2)

- Traceability is bijective: 39 criteria ↔ 39 proof-carrying criteria ↔ 39 tests; PROOF-37 is a
  `command` proof (`cmd-01`, five live consumer suites, all present in the tree) and PROOF-40 is a
  `command` proof over the merged upstream guard (`tests/behaviour/contract-plan-read-budget.test.ts`
  is present, `cmd-02` defined at `:797`).
- Every phase has at least one criterion, a write path and a verify; every `dependsOn` names an
  earlier id, so id-order execution satisfies the graph: PH-01 › PH-02 › (PH-03, PH-10) › PH-04 ›
  (PH-05, PH-07) › (PH-06, PH-08) › PH-09 › PH-11 › PH-12 › PH-13.
- The executor shape is coherent: PH-11 declares no `executor` and only mechanical steps
  (`PH-11-S02` regenerate, `PH-11-S03` inventory row), PH-12 declares `executor: doc-syncer`, PH-13
  is coder-run. `PH-09-S01`'s "Author ODR-0008 with @decision-advisor" is executable: `coder.md:40`
  and `:138` name `@decision-advisor` in the coder's delegation list, and `run-plan.md:86` hands
  only `doc-syncer`/`acceptance-author` executor phases. The asymmetry that DEC-18 resolves is
  real — `coder.md` names no `@toolsmith` — and the retained instruction now claims only what a
  check reads (`AC-43`/`PROOF-44`), with the dispatch in the `dispatch-order` note (`readBy: [pm]`).
  AC-34 remains the observable consequence of a skipped dispatch: TC-34 is `expectedOnBase: red`,
  so a missing toolsmith pass fails the phase.
- Facts spot-checked and true on the base: `CAPSULE_EVENT_KINDS` = 13 and `CAPSULE_WRITERS` = 5
  (`packages/core/src/contracts/capsule.ts:45-63`), matching the AC-27 move to 15/7;
  `PROMPT_REQUIRED_COMMANDS` = 36 with `sync` last, matching VFACT-06 and DEC-29's 39-less-`phase`;
  `packages/cli/src/output/contract-text.ts:334` reads only `sections[name]` (VFACT-31, AC-38);
  the aggregate chain ends with `exports-parity` (PH-13-S01's "ahead of the exports-parity tail");
  the `ts-aggregate` job exists at `.github/workflows/ci.yml:487` (AC-29); the four fallbacks exist
  (`deliver-ticket.sh`, `batch-deliver.sh`, `pm-liveness.sh`, `ceo-loop.sh`); `ODR-0008` is free
  (highest is ODR-0007) and PH-09 declares its file, register and index.

## Findings

No blocking findings. All seven below are non-blocking.

1. [minor] spec_completeness — `chg-GH-436-contract.yaml:50-60` (`scope.in`)
   Gap: the declared in-scope list carries ten bullets and omits the two read-surface fixes that
   `AC-38` (`:127`) and `AC-39` (`:128`) require, that DEC-25 and DEC-28 justify, and that DEC-32
   (`:253`) counts among A6's retained parts. A reader comparing ticket scope to `scope.in` would
   not see them.
   Suggested remediation target phase: specification
   Suggested fix: add one bullet naming the bounded human render and the plan-read guard, citing
   DEC-25/DEC-28.

2. [minor] plan_coverage — `chg-GH-436-contract.yaml:685-686` (PH-11 `paths`) against
   `:688-695` (PH-11 `steps`) and `:227` (DEC-18)
   Gap: PH-11 declares two `add` test paths — `tests/checks/definition-surface.test.ts` (TC-34) and
   `tests/checks/definitions-admission.test.ts` (TC-42) — and no step produces either; DEC-18's
   "PH-11's coder steps are limited to the mechanical work" reads as excluding their authoring, so
   the only two files that prove PH-11's criteria have no assigned author.
   Suggested remediation target phase: delivery_planning
   Suggested fix: extend `PH-11-S03` (or add a step) to author the two checks, and say so in
   DEC-18's consequence.

3. [minor] cross_artifact_consistency — `chg-GH-436-contract.yaml:304` (PROOF-44 predicate) and
   `:227` (DEC-18)
   Gap: both explain that the definition paths stay declared in PH-11 "because the plugin
   regeneration and the inventory row touch them", which is inaccurate — regeneration reads
   `.opencode/agents/*` and writes `.ados-claude/`, and the inventory row is `.opencode/README.md`.
   The paths are retained so the phase commit can stage the toolsmith's authored edits, which is
   the actual and sufficient reason.
   Suggested remediation target phase: specification
   Suggested fix: restate the reason as staging the authored definitions in the phase commit.

4. [minor] cross_artifact_consistency — `events.jsonl` sequence 93 (`change.preflight.v1`, head
   `164ee27ad`, revision 47) against HEAD `849f53100` / revision 52
   Gap: no preflight outcome exists for the bytes under review; the last recorded one predates the
   split. The verify set is unchanged by the split (typecheck, schema-examples, id-register,
   prompt-inventory, lifecycle-names, help-pages, ci-checks, agent-inventory, plugin-current,
   structure-suite, cmd-01), and `plan validate` at revision 52 re-read and accepted the changed
   sections, so the residual risk is low — but the evidence is stale and only the PM can author it.
   Suggested remediation target phase: delivery_planning
   Suggested fix: `@pm` runs `jaiship preflight GH-436` on revision 52 before the first delivery
   commit and records the outcome as a pm-notes `notes:` entry.

5. [nit] ac_quality — `chg-GH-436-contract.yaml:371` (PH-01-S02) and `:688` (PH-11-S02)
   Gap: the first step of PH-01 and of PH-11 is numbered `S02`; the gap is a leftover of the
   removed steps and reads to a cold coder as a missing step.
   Suggested remediation target phase: delivery_planning
   Suggested fix: leave as-is (AC-08 `:89` cites `PH-01-S02`) or add one note that ids are stable
   and non-contiguous after the split. No action required for readiness.

6. [nit] plan_doc_update_coverage — `chg-GH-436-contract.yaml:13-49` (`goal.docs`) against `:728`
   (PH-12-S02)
   Gap: PH-12 updates `doc/planning/oss-tooling/milestones/m6/commands/` as a reference page set,
   but `goal.docs` names only `cli-command-registry.md`.
   Suggested remediation target phase: specification
   Suggested fix: add the milestone command feed to `goal.docs`.

7. [nit] cross_artifact_consistency — `chg-GH-436-contract.yaml:800` (`flags.active`) against
   `:242` (DEC-26)
   Gap: the `data` flag is active and VFACT-32 lists "acceptance tests written first" as a data
   add-on; the deferral to #469 is recorded only in DEC-26/DEC-32, so a reader of the flags section
   alone would expect it here. The deferral is owner-authorized and I do not re-open it; the
   notice is the only gap.
   Suggested remediation target phase: delivery_planning
   Suggested fix: no artifact edit required if the PM cites DEC-26 in the admission notes; one
   flag note would also close it.

## Prior-finding disposition (dedup)

Iteration 5 raised six findings; all six are closed by revision 52 and none persists:
(1) `PROOF-36` retired; (2) `AC-42`/`PROOF-43` retired; (3) `PH-01-S02` no longer carries a proof
it cannot satisfy — it is now the contracts step; (4) `DEC-18`/`AC-43` narrowed, no tool run claims
to prove the dispatch, `dispatch-order` note names `pm`; (5) `DEC-26` reduced to plain admission;
(6) the `AC-36` "one case per criterion" nit retired.

## Judgment calls

- **A PASS with minors.** Each facet passes on substance: the split removed scope without leaving a
  dangling reference, and the retained surface is proven, phased and ordered. The seven findings are
  legibility, evidence-freshness and authoring-assignment items; none leaves a criterion unproven or
  a phase unexecutable, so none blocks delivery.
- **Finding 4 is the most arguable.** I would normally treat a missing preflight on the final
  revision as process friction, not a readiness defect, because its only failure mode here — a
  verify naming a file the change creates — is excluded by the unchanged verify set and by the
  verify-on-base note. Recorded so the PM closes it before the first commit.
- **The `data` flag's deferred add-on is not a contradiction.** VFACT-32 describes the pack's rule;
  DEC-26 and DEC-32 record the owner's deferral to #469, no retained criterion depends on it, and
  the flag is carried with the deferral documented. Judging execution, not the split.
- **The toolsmith seam is accepted as designed.** `AC-43`/`PROOF-44` now assert only that no step
  edits a definition and no step hands prompt authoring to the coder — both observable — while the
  dispatch stays an operating instruction the PM carries out, with AC-34's red-on-base check as the
  detectable consequence of a skipped dispatch.

## Recommendation

The Definition of Ready is met. Delivery may proceed on revision 52: `@pm` closes finding 4
(preflight at the reviewed head) and may hand the branch to `@coder` for PH-01.
