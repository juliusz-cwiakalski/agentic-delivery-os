# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-614
Date: 2026-12-20 (read started 2026-12-19)
Pause Required: no

Reader: readiness-reviewer (pre_code_read, round 2)
Contract: revision 35, bundle sha256:a1b49d096dc15578fe2a2786f2fc167be760952fce74da85b22c2179fa4c7e2d
Tree read: 177d2a34d (branch fix/GH-614/gate-battery-bound-and-timed-out-record); the tree delta since
the round-1 read 1c9de7bb0 touches doc/changes only, so round-1 source evidence is reused.
Shape: phased (5 phases); flags contract, thin-coverage, data, irreversible.
Scope: widened to every facet, because revision 35 changes scope (an acceptance-author phase), three
interfaces (API-2, API-3, API-4) and risk (two owner flags). Read as the round-1 findings plus the
by-id delta of the seven sections from revision 2 to revision 35.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Notes: each material gap is counted once, under the facet that owns it. RFIND-10 is also a
cross-artifact gap and RFIND-11 also leaves the Definition of Done without the `data` flag's
acceptance obligation; neither is double-counted. Revision 35 addresses every round-1 finding with a
matching edit (table below). Both new material findings were introduced by that revision.

## Reproduction

Established on this tree (reads and admitted commands):
- `bun test` on base: tests/acceptance/capsule-additive-keys.acceptance.test.ts 9 pass,
  tests/structure/capsule-contract.test.ts 15 pass, tests/checks/t5-current-truth.test.ts 23 pass,
  tests/checks/operator-contract-invariance.test.ts 5 pass, tests/behaviour/preflight-pass.test.ts
  9 pass.
- `CAPSULE_PAYLOAD_FIELDS["gate.outcome"]` is required three and optional five keys
  (packages/core/src/contracts/capsule.ts:109-114). The strict append refuses an undeclared key as
  `capsule.invalid-vocabulary` (packages/adapters/src/file/capsule.ts:218-220).
- The acceptance obligation set of the stored contract is empty. A scratch test in the per-change
  `.local` scope drove the shipped `parseContractValue` and `selectObligationRunTargets` over the
  revision 35 contract: base leg `{"ok":false,"code":"change.ref.unresolved","detail":"no obligation
  matches leg base scope acceptance"}`; the candidate leg answers the same for `leg candidate`.
- `jaiship plan validate GH-614` is valid. `jaiship review rounds allowed GH-614 --reader
  pre-code-reader --round 2` answered allowed=yes, ceiling=3. `jaiship blockers list GH-614` reports
  revision 4 with no open items. `jaiship contract classify GH-614` (writes nothing) still proposes
  `first-of-a-kind`.
- VFACT-10's pins are where stated: tests/checks/doc-conformance.test.ts:3846-3853 and
  tests/checks/t5-current-truth.test.ts:146-156. No other suite pins a sentence PH-04 rewrites.
- Release boundary: `.changeset/gh-595-preflight-check-timing-and-reuse-minor.md` lists the five
  fixed-group packages at minor, the same shape PH-05 declares; `.changeset/config.json` holds those
  five as one fixed group.
- Key count: only tests/fixtures/dispatch/operator/contract-baseline.ts:178 carries 137, and only the
  two declared suites enumerate `VERIFY_BRANCH` exactly.
- Payload cap: `CAPSULE_MAX_EVENT_PAYLOAD_BYTES` is 4 KiB (packages/core/src/contracts/capsule.ts:221);
  the 21 `scripts.check` steps serialize to about 1.4 KB, the longest label is 50 characters.
- Docs: the only pages stating the quality-gates bound are feature-verify-gates.md:143 and :331, both
  in PH-04; the other "1 800 000" hits are `lane.ci-wait`.

Not run: `lint change` and `preflight` append `gate.outcome` events and `obligation run` records a
leg; they are writer's commands, so the leg refusal is reproduced through the shipped selector
instead.

Could not be reproduced from this lane: the ticket's lane-record figures (RFIND-07 stands) and two
lanes interleaving appends in `quality-gates-runs.jsonl`, which is reasoned from the scope
definition (RFIND-15).

## Round-1 findings against revision 35

| Finding | State in revision 35 |
|---|---|
| RFIND-01 changeset | Addressed: PH-05 declares `.changeset/gh-614-quality-gates-bound-minor.md`, AC-04, PROOF-08, DEC-05, NG-03 and OQ-02 name it |
| RFIND-02 key count | Addressed: PH-02-S01 raises the baseline to 138, PROOF-10 and TC-09 pin it, `cmd-operator-invariance` cited |
| RFIND-03 owner flags | Addressed: `data` and `irreversible` are active, owner-gate receipt in pm-notes |
| RFIND-04 floor consequence | Addressed in DEC-02 consequences and PH-04-S01 |
| RFIND-05 carrier | Addressed: error detail plus `gate.outcome` payload, unchanged-head duplicate stated in AC-03, TC-05, PH-03 |
| RFIND-06 phrase pins | Addressed in AC-05, PROOF-09, TC-08; one residue remains in the PH-04 goal (RFIND-14) |
| RFIND-07 ticket figures | VFACT-09 reworded; stands as recorded |
| RFIND-08, RFIND-09 | Accepted by the PM |

RFIND-01 to RFIND-07 are still `raised`; resolving them belongs to delivery and review, not to this
round.

## Findings

1. [material|major] plan_code_area_coverage — contract#work.PH-03-S01, work.PH-05 (RFIND-10, `contract`)
   Gap: PH-03-S01's seven-key allowlist turns `tests/behaviour/preflight-pass.test.ts` red, and the
   plan neither declares nor cites the file. Lines 61-67 assert the optional list equals the literal
   five keys; `bun test` gives 9 pass on base. `grep -c preflight-pass chg-GH-614-contract.yaml`
   prints 0. PH-05-S01's twelve cited commands stay green; its ts-aggregate gate and `pnpm test` fail
   on a path outside every phase's write set. Same class as RFIND-02.
   Suggested remediation target: contract (PH-03 paths and PH-03-S01, work.commands)
   Suggested fix: declare the file in PH-03 with "update the optional list to seven keys" and cite
   `bun test tests/behaviour/preflight-pass.test.ts` as a PH-03 verify command.

2. [material|critical] test_traceability — contract#proofs.tests, proofs.obligations, work.PH-01 (RFIND-11, `contract`)
   Gap: no obligation resolves to the declared acceptance path, so `obligation run --leg base --scope
   acceptance` refuses `change.ref.unresolved` (reproduced over the stored contract), and the
   candidate leg refuses the same way. The acceptance author's step 7 cannot be recorded and
   doc/guides/change-lifecycle.md:282 makes that recording an exit criterion, so PH-01 cannot
   complete. No coder phase cites `cmd-acceptance`, so the suite's red-to-green is recorded nowhere.
   Suggested remediation target: contract (proofs.tests, proofs.obligations, work.PH-01 and the post-coder phase)
   Suggested fix: add `TC-10` on tests/acceptance/capsule-additive-keys.acceptance.test.ts and one
   `PROOF-11` for AC-03 with `expectedOnBase red`, as GH-527 did (TC-11, PROOF-12); cite
   `cmd-acceptance` in PH-03 and PH-05.

3. [useful|minor] plan_coverage — contract#work.PH-01-S01 (RFIND-12, `contract`)
   Gap: PH-01-S01 cites `cmd-acceptance` expecting exit 0 in the phase whose own product is red on
   base by design. `step done` records every declared verify as pass without running it
   (packages/cli/src/commands/step.ts:716-725).
   Suggested remediation target: contract (work.PH-01-S01 and the PH-01 phase verify)
   Suggested fix: verify PH-01 with `cmd-typecheck` only, as GH-527's acceptance phase did.

4. [useful|minor] fact — contract#facts.VFACT-02 (RFIND-13, `fact`)
   Gap: the fact's check says an undeclared key is refused `capsule.payload-invalid`; the adapter
   returns `capsule.invalid-vocabulary` (packages/adapters/src/file/capsule.ts:220), which
   tests/structure/capsule-contract.test.ts:310 and the acceptance file assert.
   Suggested remediation target: contract (VFACT-02)
   Suggested fix: correct the code in the fact's check.

5. [useful|minor] cross_artifact_consistency — contract#work.PH-04 goal (RFIND-14, `contract`)
   Gap: the PH-04 goal still ends "while preserving every existing required phrase" while PH-04-S01
   replaces the CHG520 table row and the five-optional phrase. Persistent residue of RFIND-06.
   Suggested remediation target: contract (PH-04 goal)
   Suggested fix: say "updating the phrases TC-08 names and preserving every other required phrase".

6. [useful|minor] decision_capture — contract#decisions.DEC-02, proofs.PROOF-04 (RFIND-15, `data`)
   Gap: the active `data` flag owes a concurrency rehearsal; none is planned for the one
   repository-shared file the change appends to, and DEC-02 is silent on concurrent appends.
   Suggested remediation target: contract (DEC-02, TC-04)
   Suggested fix: state the concurrency answer in DEC-02 and add one case to TC-04 for interleaved
   appends and a torn trailing line.

7. [useful|nit] process — packages/core/src/domain/acceptance-guard.ts:192 (RFIND-16, `process`)
   Gap: plan validation accepts a `data` contract with no proof on its acceptance path while
   `obligation run` refuses the empty set. Outside this change; a ticket must be filed if none
   tracks it.
   Suggested remediation target: PM (typed tooling item)
   Suggested fix: none in this change.

8. [cosmetic|nit] ac_quality — contract#criteria.AC-04, AC-05 (RFIND-17, `contract`)
   Gap: criteria doubled in length (186 and 164 words against a guide of 40) and AC-04 joins four
   assertions. Warning only.
   Suggested remediation target: contract (criteria)
   Suggested fix: split AC-04 at the changeset assertion; trim AC-05 to the statements TC-08 pins.

Not recorded as findings: PROOF-10's `expectedOnBase green` is accurate (the suite is an invariance
guard and PROOF-02 carries the base red); PROOF-08's predicate lists claims the ts-aggregate gate
does not establish by itself, and the obligation is not required for merge.

## Open items for the PM

- RFIND-01 to RFIND-07 remain `raised`; RFIND-10 and RFIND-11 block.
- The `first-of-a-kind` proposal (RFIND-08) is still unconfirmed and unremoved.
- RFIND-16 needs a tooling ticket if none tracks it.

Next: `jaiship workflow reopen GH-614 contract --reason RFIND-11`. Round 3 is earned by this
round's material findings and the tool's ceiling (3) decides.
