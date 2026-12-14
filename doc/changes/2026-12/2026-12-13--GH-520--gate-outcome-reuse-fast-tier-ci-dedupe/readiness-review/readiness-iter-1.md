# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-520
Date: 2026-12-13
Pause Required: no
Contract revision read: 4 (bundle sha256:7a4aa330cf92f69ed775ccfbb9625dfed56b26d5750899c8f472183ca01b8b82)
Shape: phased (5 phases, 8 active flags)

## Scope read

Ticket GH-520 (GitHub), the pre-code-reader bundle, the stored
`chg-GH-520-contract.yaml` (345 lines), `doc/spec/**` pages the change plans to
reconcile plus the pages that state the facts it revises, and the cited source:
`packages/core/src/contracts/capsule.ts`, `packages/core/src/domain/capsule.ts`,
`packages/adapters/src/file/capsule.ts`, `packages/cli/src/production.ts`,
`packages/cli/src/commands/verify-gates.ts`, `packages/core/src/domain/verify-gates.ts`,
`packages/core/src/config/catalog.ts`, `packages/core/src/contracts/verify-gates.ts`,
`packages/core/src/contracts/merge.ts`, `packages/cli/src/commands/index.ts`,
`scripts/checks/ci-topology.ts`, `scripts/checks/ci-bindingness.ts`,
`scripts/checks/script-surface.ts`, `scripts/checks/help-guide-coverage.ts`,
`scripts/gate/battery-durations.ts`, `.github/workflows/ci.yml`, `package.json`,
`tests/gate/gate-wiring-invariants.test.ts`, `.jaiship/config.yaml`.

## Reproduction (reproduce-before-judging)

Ran, and observed:

- `gh issue view 520` — ticket scope and five acceptance criteria read verbatim; the
  measured history (57 runs / 19.6 h; 116.6 min single run; 48-60 min CI runs) is a
  historical measurement and is not reproducible in this worktree. Not treated as
  established; no finding rests on it.
- `gh api repos/juliusz-cwiakalski/agentic-delivery-os/branches/main-tools/protection/required_status_checks`
  — the required contexts on the integration branch are the seven bash-job display
  names (`Verify Claude Code plugin is current`, `Delivery mutation sandbox`,
  `Bash test suites`, `Inception doc-set consistency guard`, `Result-tuple doc guard`,
  `Shellcheck`, `Doc distribution drift guard`) plus `Check PR base branch`; no `ts-`
  job is required. This is the evidence under RFIND-04.
- `jaiship context bundle GH-520 --for pre-code-reader` — shape phased, revision 4,
  no missing section.
- `jaiship plan validate GH-520` — verdict valid, artifact the contract projection.
- `jaiship review rounds allowed GH-520 --reader pre-code-reader --round 1` —
  allowed=yes, ceiling=3.
- Every declared `work.paths` entry checked against the tree: the eight paths declared
  `add` (`contracts/gate-tier.ts`, `domain/gate-tier.ts`, `contracts/product-tree.ts`,
  `domain/product-tree.ts`, `adapters/src/git/product-tree.ts`, `domain/gate-reuse.ts`,
  `app/gate-run.ts`, `commands/verify-gate-run.ts`, `scripts/gate/tier.ts`,
  `TDR-0094`) are absent as declared; every other declared path exists.
- `TDR-0094` is the next free decision id after TDR-0093 (index, register and the
  decisions directory all agree).

Read, and observed, per VFACT:

- VFACT-01 true — `CAPSULE_PAYLOAD_FIELDS["gate.outcome"]` declares required
  `gateSet, headSha, gates` with `optional: []` and `CapsuleGatePayload` carries
  exactly three fields.
- VFACT-02 true — `payloadFieldViolations` builds the allowed set from required plus
  optional and reports `undeclared payload key`.
- VFACT-03 true — `capsuleGateEventKey` derives the key from `[gateSet, headSha]`.
  Additionally: a duplicate key is a parse-time refusal (`capsule.duplicate-key`,
  domain/capsule.ts:167) and the file runtime no-ops it (`appended: false,
  reason: "duplicate"`, adapters/src/file/capsule.ts:250). That is the evidence under
  RFIND-03.
- VFACT-04 true — `gatesGreen` is `gateVerdict(gateSet.startsWith("delivery.merge.gates.v1"))`
  (production.ts:10572) and `gateVerdict` (production.ts:10138) reads only the entry
  verdicts; it reads no tier and no identity. Evidence under RFIND-07.
- VFACT-05 true — `verify gates` appends one `gate.outcome` with gate set
  `<schemaVersion>:<ids>` and runs no local battery.
- VFACT-06 true — `VERIFY_BRANCH` declares exactly one key, `suite-map`.
- VFACT-07 true — `BASH_JOBS` (7) and `TS_JOBS` (17) are pinned, `validate` pins
  `pull_request.branches` to main-tools, and `removedLineViolations` is additions-only
  outside the `bash-tests` run block.
- VFACT-08 true — `FORBIDDEN` refuses the five bypass constructs in every `ts-` job.
- VFACT-09 true — `ci.yml` triggers on push to main/main-tools/feat/**/fix/** and on
  pull_request to main/main-tools, and declares no `concurrency` key.
- VFACT-10 true on its load-bearing claim — the chain has 21 steps, the pre-check sits
  before `pnpm test`, and no `scripts/gate/` entry is in the chain; its breakdown
  sentence is off by one (RFIND-16).
- VFACT-11 true — `test` is `bun run scripts/gate/battery-durations.ts run` and the
  five fail-open conditions are declared.
- VFACT-12 true — `ALTERNATE_AGGREGATES` is verify, ci, all, validate, precommit, so
  `check:fast` is permitted, and the aggregate check keeps its literals.

Could not establish: the wall-clock durations the ticket and AC-03 cite, and GitHub's
own check-suite association for a cancelled pull_request run. Both are recorded as
gaps in RFIND-05 and RFIND-04 rather than assumed.

## Facet Summary

- spec_completeness: FAIL (RFIND-06)
- ac_quality: FAIL (RFIND-04)
- plan_coverage: PASS
- test_traceability: FAIL (RFIND-05)
- cross_artifact_consistency: FAIL (RFIND-03)
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS (RFIND-14 useful)
- plan_code_area_coverage: PASS (RFIND-13 useful)
- dod_defined: FAIL (RFIND-07)

## Findings

1. RFIND-03 [material|critical] cross_artifact_consistency — chg-GH-520-contract.yaml AC-02 / DEC-03 / API-4
   Gap: the reuse appends at the current head inside the recorded gate set, and the
   fresh outcome a later invalidation demands is recorded at the same `(gateSet,
   headSha)` key. An invalidation that does not move the head — a merge-base move, the
   only one of AC-02's vectors that leaves the head unchanged — runs the tier and then
   cannot record it: the append is a silent duplicate no-op
   (adapters/src/file/capsule.ts:250), and the stale reused outcome stays the latest
   merge gate outcome, so `gatesGreen` remains true. AC-01's "a re-run appends nothing"
   relies on the same mechanism and cannot distinguish the two cases.
   Suggested remediation target: contract (API-4, AC-01, AC-02, DEC-03)
   Suggested fix: carry the base identity in the recorded gate set identity (or a
   gate-run gate set), and add the vector "an unchanged head whose base moved records
   a fresh full-tier outcome" to AC-02 and its proof.

2. RFIND-04 [material|critical] ac_quality — chg-GH-520-contract.yaml AC-04 / PROOF-04 / TC-08
   Gap: the exception is stated over the ref, but a pull_request run carries
   `refs/pull/<n>/merge`, and ci-topology pins pull-request targets to main-tools
   (ci-topology.ts:307), so the merge candidate's own run is cancellable by the
   head-shared group. The head-binding expression is unspecified, so "head-keyed"
   cannot be pinned and a `github.sha`-only group would not dedupe at all (for a
   pull_request event `github.sha` is the merge commit). The required contexts on
   main-tools are the seven bash jobs (branch-protection API read); they are attached
   to the run this design makes cancellable, and a cancelled required context is not a
   success. PROOF-04's predicate also claims the guard's two refusals while citing only
   TC-08 (ci-wiring), not TC-09/TC-10.
   Suggested remediation target: contract (API-6, AC-04, PROOF-04, DEC-06)
   Suggested fix: state both exact expressions (group on
   `github.event.pull_request.head.sha || github.sha`; cancellation false for
   `github.ref == 'refs/heads/main-tools'` and for `github.base_ref == 'main-tools'`),
   name the required-context risk and its mitigation, and cite TC-08/TC-09/TC-10 or
   split the obligation.

3. RFIND-05 [material|major] test_traceability — chg-GH-520-contract.yaml AC-03 / PROOF-03 / TC-07 / OQ-01
   Gap: 300 s per step does not bound the tier the ticket bounds at about five minutes
   (nine steps at the bound is 45 minutes). No phase declares the change's
   `measurements.md`, the delivered home for measured values (nonfunctional.md:191,
   and three 2026-12 changes carry one), so "recorded in the change's measurements" has
   no declared artifact. PROOF-03 is method `test` and TC-07 is gate-wiring, which
   cannot measure wall clock. `doc/spec/nonfunctional.md`, the measured-target table,
   is not in `goal.docs`.
   Suggested remediation target: contract (AC-03, PROOF-03, PH-03 paths, goal.docs)
   Suggested fix: bound the tier (sum) as well as the step, add
   `<change_folder>/measurements.md` to PH-03, make the measurement a
   `method: command` or a recorded-artifact obligation, and add the nonfunctional row.

4. RFIND-06 [material|major] spec_completeness — chg-GH-520-contract.yaml API-5 / AC-06 / OQ-02
   Gap: `verify.evidence-paths` has no declared grammar. The contract refuses
   README.md and product, test, script, agent, configuration and workflow prefixes, but
   never states what a legal prefix is, and never refuses an empty prefix, `/`, a
   whole-tree prefix, or `doc/spec`, `doc/decisions`, `doc/planning` — a product of
   record. The ticket allows "a config-declared list", and OQ-02 concedes "an
   exclusion can hide a product change"; AC-06 would still pass with such a list.
   Suggested remediation target: contract (API-5, AC-06)
   Suggested fix: declare the closed grammar (allowed namespaces, length and shape
   bounds) and add refusal vectors for empty, absolute, whole-tree and doc/spec-like
   prefixes to AC-06 and TC-02.

5. RFIND-07 [material|major] dod_defined — chg-GH-520-contract.yaml DEC-04 / AC-03 / PROOF-03
   Gap: the tier is written but no reader refuses a fast one for the merge question.
   `gatesGreen` ignores tier (production.ts:10572) and API-4 does not name the gate set
   `verify gate-run` records under, so a `tier: fast` outcome recorded under
   `delivery.merge.gates.v1` satisfies the merge guard. DEC-04's "a fast run cannot
   silently stand in for a full one" is therefore unenforced, and its proof (TC-07) is
   a plan test.
   Suggested remediation target: contract (DEC-04, API-4, AC-03, PROOF-03)
   Suggested fix: state the gate set per tier (fast outside the merge set) or extend
   `gatesGreen` to reject a non-full tier, and add that assertion to a cited test.

6. RFIND-08 [useful|minor] design — DEC-02 / AC-01
   Gap: `doc/changes/**` and `.changeset/**` are inputs to two full-tier steps
   (`changeset-precheck`, `doc-conformance`), so a reused outcome proves the product
   tree, not that the battery would pass on this tree.
   Suggested remediation target: contract (DEC-02, AC-01)
   Suggested fix: state the limit, or re-run the excluded-input steps before reuse.

7. RFIND-09 [useful|minor] design — API-3 / AC-02
   Gap: "a clean working tree" is undefined for ignored output; `node_modules`,
   `packages/*/dist` and `tmp/**` are untracked in an installed clone, so a literal
   reading refuses reuse wherever it is meant to help.
   Suggested remediation target: contract (API-3, AC-02)
   Suggested fix: define clean as no tracked modification and no untracked, non-ignored
   file.

8. RFIND-10 [useful|minor] contract — DEC-01 / PROOF-07 / flags.risks
   Gap: both cite `RSK-01`, which is not declared anywhere in the contract, and
   `flags.risks` is empty while `irreversible` and `security` are active; the stated
   risk (an older binary refuses the extended payload and the capsule stops parsing)
   has no recorded entry.
   Suggested remediation target: contract (flags.risks, DEC-01)
   Suggested fix: declare the risk with its mitigation (writer and reader in one
   release) or drop the citation.

9. RFIND-11 [useful|minor] design — API-5 / DEC-05 / TC-07
   Gap: the refusal "a full tier that omits a chain step is `config.value.invalid`"
   cannot be evaluated in core, which cannot read `package.json`; the drift is caught
   only by TC-07, so the declared refusal is unimplementable as stated.
   Suggested remediation target: contract (API-5, DEC-05)
   Suggested fix: put the drift check where the chain is visible and say so.

10. RFIND-12 [useful|minor] security — DEC-03 / PROOF-01, packages/cli/src/production.ts:10572
    Gap: the reuse rule authenticates nothing beyond the record's own claim, and the
    delivered guard already accepts any appended merge gate outcome, so the trust
    boundary is pre-existing and out of this change's declared scope.
    Suggested remediation target: contract (an open item naming the separate ticket)
    Suggested fix: state the bound in DEC-03 and file a ticket for the guard's trust
    boundary.

11. RFIND-13 [useful|minor] coverage — PH-03, packages/cli/src/commands/index.ts
    Gap: PH-03 adds the verb file but not the barrel every command registers through.
    Suggested remediation target: contract (PH-03 paths)
    Suggested fix: add `packages/cli/src/commands/index.ts`.

12. RFIND-14 [useful|minor] contract — goal.docs / AC-08
    Gap: `feature-merge-verify-deploy.md` states the `delivery.merge.gates.v1` evidence
    rules and `feature-monorepo-scaffold-toolchain.md` states what `ci-topology` pins;
    both facts move and neither page is listed.
    Suggested remediation target: contract (goal.docs, AC-08)
    Suggested fix: list both pages and name the sentence each gains.

13. RFIND-15 [useful|minor] design — DEC-04 / AC-03
    Gap: the ticket names structure and unit checks in the fast tier and
    `test:affected:run` is the delivered selective runner, yet the declared fast tier
    runs no test and gives no reason for excluding it.
    Suggested remediation target: contract (DEC-04, AC-03)
    Suggested fix: include the affected runner in the fast tier or state why it is out.

14. RFIND-16 [cosmetic|nit] fact — VFACT-10
    Gap: "the fourteen invariant steps" — the chain carries fifteen after
    `check:boundaries` (21 = 6 + 15).
    Suggested remediation target: contract (VFACT-10)
    Suggested fix: say fifteen.

## State this review left

- Findings RFIND-03 to RFIND-16 recorded; RFIND-01 and RFIND-02 were probe findings
  raised while the shared state fence refused writes and are withdrawn.
- `jaiship lint change GH-520` was run as a read and appended its own
  `change.lint.v1` gate.outcome (sequence 20) through the lint writer. No artifact,
  contract byte, spec page or event was hand-edited; that append is the lint command's
  own write and is disclosed here.
- Nothing else was written: no source change, no contract edit, no spec edit, no
  round-ceiling raise.
