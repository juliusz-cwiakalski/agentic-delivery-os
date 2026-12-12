# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-496
Date: 2026-12-11
Pause Required: no

> The owner flag gate published as `owner-gate GH-496` (irreversible, protected-path) is
> still unanswered. It is a genuine owner sign-off and an external delivery precondition,
> not a contract defect; the PM must obtain it before PH-05. The DoR pause flag is not set
> for it because the question is already queued and replaces no contract revision.

## Reproduction (what was read and run)

- Source ticket read directly: `gh issue view 496 -R juliusz-cwiakalski/agentic-delivery-os`
  (title, body, milestone M6). The bundle's `ticket` section was absent because the tracker
  read was not supplied; the ticket body was loaded from GitHub instead.
- Contract read at revision 3 (`jaiship context bundle --for pre-code-reader --ref GH-496`,
  `jaiship contract show GH-496`), plus the full stored YAML.
- Every VFACT checked against the repository head:
  - VFACT-01/02: `packages/core/src/contracts/contract.ts` (seven header keys, six kinds),
    `packages/core/src/contracts/commit.ts` (eleven commit types), `schemas/contract.schema.json`
    (thirteen-key required list, `additionalProperties: false`). Confirmed.
  - VFACT-03: `packages/core/src/domain/merge-landing-subject.ts` (100 code units, three
    refusal reasons), `packages/core/src/contracts/merge.ts`. Confirmed.
  - VFACT-04: `packages/core/src/domain/merge-transaction.ts#landingInputOf` and
    `MERGE_LANDING_COMMIT_MESSAGE`. Confirmed.
  - VFACT-05: `packages/adapters/src/github/client.ts` (`commit_title`/`commit_message`) and
    `packages/adapters/src/gitlab/client.ts` (`squash_commit_message`). Confirmed.
  - VFACT-06: `packages/adapters/src/git/merge.ts#readChangeRecord` (one `ls-tree`, one
    `cat-file`, byte cap refuses). Confirmed.
  - VFACT-07: `packages/cli/src/output/contract-text.ts` (65 536-byte bound) and
    `packages/cli/src/commands/contract.ts#showHandler` (full and truncated arms). Confirmed.
  - VFACT-08/09: `.opencode/agents/pr-manager.md` (description from the branch diff, verbatim
    squash rule), `.ai/agent/pr-instructions.md` (no title/body update operation). Confirmed.
  - VFACT-10: `CONTRACT_LINT_STEP_IDS` (nine) and `LINT_CHANGE_FAILURE_CODES` (fifteen).
    Confirmed.
  - VFACT-11/12: `contractScanStrings`, `secretStep`, 256 KiB cap, byte-for-byte re-emission.
    Confirmed.
  - VFACT-13: `scripts/checks/contract-schema-examples.ts` (GH-389/GH-416 examples, negative
    fixtures with `expectField`). Confirmed.
  - VFACT-14: `.jaiship/config.yaml` `commandPolicy.allow` and `surfaceMap`. Confirmed.
  - VFACT-15: `contract-write.ts` emits `contract.written` with revision, sections, reason,
    throughCommand and optional identifiers. Confirmed; the payload is a closed key set.
- Verify commands run on the base head (all exit 0):
  - `pnpm typecheck`
  - `bun test tests/behaviour/contract-schema.test.ts tests/checks/contract-schema-examples.test.ts` (30 pass)
  - `bun test tests/behaviour/contract-write-events.test.ts tests/behaviour/contract-cli-set.test.ts` (22 pass)
  - `bun test tests/behaviour/lint-change.test.ts tests/behaviour/lint-change-secrets.test.ts` (9 pass)
  - `bun test tests/behaviour/merge-landing-metadata.test.ts tests/behaviour/merge-landing-subject.test.ts` (44 pass)
  - `bun test tests/behaviour/contract-show-bounded-render.test.ts tests/behaviour/contract-cli-show.test.ts` (3 pass)
  - `bun test tests/checks/definition-surface.test.ts tests/checks/contract-plugin-current.test.ts tests/checks/contract-prompt-inventory.test.ts` (20 pass)
  - `bun test tests/checks/changeset-precheck.test.ts` (13 pass)
  - `jaiship plan validate GH-496` -> valid, tier=full.
  - `jaiship lint change GH-496` -> pass (warnings only).
- Checked and not verifiable before delivery: a live provider's rendering of the crafted
  landing input; the change's own PR/landing (nothing delivered yet).
- Accidental record: a first `review verdict ... --verdict pass` call was issued in error and
  then superseded by `review verdict ... --verdict fail` at the same reader/round. Both
  append-only events stand; the latest verdict is `fail` and the material findings below
  make the round a fail.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Findings

1. [major] cross_artifact_consistency — contract#AC-02 (RFIND-01)
   Gap: The type-to-prefix row uses `changeType: feature`, which is outside `COMMIT_TYPES`;
   it is refused as an invalid enum and never exercises the agreement.
   Suggested remediation target: contract (AC-02 row -> `changeType: feat`).
   Suggested fix: Change the row's `changeType` to a declared commit type and add a second
   row that stores a valid type with a different title prefix.

2. [critical] cross_artifact_consistency — contract#AC-04, DEC-03, TC-03, TC-06 (RFIND-02)
   Gap: All-or-none is placed at the schema by TC-03/PH-01-S03 and at lint by DEC-03. If the
   schema refuses partial, AC-04/PROOF-04/TC-06's "squash absent but deliveryRequest present"
   arm is unreachable; if it allows partial, TC-03 and the negative fixture are wrong.
   Suggested remediation target: contract.
   Suggested fix: Declare exactly one home for all-or-none, make AC-04's fallback
   reachable (or delete it), and align TC-03/PH-01-S03.

3. [major] plan_code_area_coverage — contract#PH-01 (RFIND-03)
   Gap: PH-01 omits `packages/core/src/contracts/capsule.ts`,
   `packages/core/src/contracts/change.ts`, `tests/checks/contract-light-card.test.ts` and
   `tests/behaviour/contract-events.test.ts`, all of which pin the closed `contract.written`
   payload key set that must gain `deliveryMetadata: declared`.
   Suggested remediation target: contract (PH-01 paths).
   Suggested fix: Declare those four paths and add the payload key-set tests to the phase.

4. [major] plan_code_area_coverage — contract#PH-03 (RFIND-04)
   Gap: PH-03 omits `tests/structure/merge-refusal-rows.test.ts`,
   `tests/structure/defect-f1-merge-refusal-containment.test.ts`,
   `tests/structure/supervision-error-family.test.ts`, `packages/core/src/contracts/index.ts`
   and `packages/core/src/index.ts`; the closed `title-mismatch` reason has no declared home.
   Suggested remediation target: contract (PH-03 paths).
   Suggested fix: Declare the pinned suites and barrel files, and name the closed reason
   list beside `merge.landing-metadata-divergent`.

5. [major] plan_code_area_coverage — contract#PH-05, TC-10 (RFIND-05)
   Gap: `tests/checks/definition-surface.test.ts` is declared `access: read`, but TC-10
   requires adding the pr-manager/pm contract-read assertion there.
   Suggested remediation target: contract (PH-05 paths).
   Suggested fix: Declare the file as a write path and add the assertion step.

6. [critical] spec_completeness — contract#PH-07, AC-03, DEC-06 (RFIND-06)
   Gap: PH-07 says the change's own PR and landing read the delivery metadata this contract
   declares, but GH-496's contract declares none of the three keys and no phase adds them;
   the ticket's "by the change's own delivery" acceptance and the PR path for a pre-change
   contract are unmet or unspecified.
   Suggested remediation target: contract.
   Suggested fix: Either schedule a contract revision adding `changeType`,
   `deliveryRequest` and `squash` to GH-496 before `pr_creation`, or state the diff-derived
   fallback for a pre-change contract and drop the PH-07 claim.

7. [major] test_traceability — contract#PROOF-03, TC-09, TC-10 (RFIND-07)
   Gap: The ticket's "PR create/update from the contract" test is missing; PROOF-03 admits
   it does not prove a provider record was created with the values.
   Suggested remediation target: contract (proofs/tests).
   Suggested fix: Add a PR create/update proof through the fixture provider asserting the
   title and body equal the contract values.

8. [major] plan_coverage — contract#DEC-04, PH-03-S02, AC-02 (RFIND-08)
   Gap: DEC-04's consequence that `squash.commitTitle` is still validated by the landing
   header contract and refuses `merge.landing-subject-unusable` has no criterion, work step,
   or proof/test; AC-02 never validates `squash.commitTitle`.
   Suggested remediation target: contract.
   Suggested fix: Add a criterion/proof for an unusable `squash.commitTitle` and a work step
   that validates it through the landing header contract.

9. [major] plan_doc_update_coverage — contract#goal.docs, PH-01/03/05/06 (RFIND-09)
   Gap: `feature-quality-gates-and-pr.md`, `feature-capsule.md`,
   `feature-change-write-transaction.md` and `feature-adapter-ports.md` state behavior this
   change alters and are in no phase or `goal.docs`.
   Suggested remediation target: contract (`goal.docs` and the phase paths).
   Suggested fix: Add the four pages and the assertions/updates they require.

10. [major] cross_artifact_consistency — contract#PH-03-S01, AC-06 (RFIND-10)
    Gap: The merge's behavior when the optional contract read is missing, unreadable, or
    over the 256 KiB cap is undeclared (fall back vs refuse); AC-06 covers only a readable
    pre-change contract.
    Suggested remediation target: contract.
    Suggested fix: State the fallback/refusal for each read outcome and add a compatibility
    proof for an earlier-shape change with no contract file.

11. [major] test_traceability — contract#PH-01-S02, DEC-03, TC-04, AC-01 (RFIND-11)
    Gap: The creation-write refusal and `deliveryMetadata: declared` marker (the mechanism
    that makes the readiness rule fire) and TC-04 are not traced to any criterion or proof.
    Suggested remediation target: contract.
    Suggested fix: Add a criterion/proof for the creation refusal and marker, or extend
    AC-01 to observe them.

12. [minor] process — contract#PH-03 (RFIND-12)
    Gap: Ticket Relations says sequence after #493 or coordinate; #493 is OPEN and this
    change rewrites `merge-transaction.ts`, but no sequencing/coordination is recorded.
    Suggested remediation target: contract (note or pm-notes).
    Suggested fix: Record the sequencing choice and the owner of the coordination.

13. [nit] cross_artifact_consistency — contract#DEC-02, VFACT-02 (RFIND-13)
    Gap: The ticket's list names `security` and omits `style`/`revert`; DEC-02 adopts
    `COMMIT_TYPES` and never says how a security change is typed.
    Suggested remediation target: contract (DEC-02).
    Suggested fix: State the mapping of the ticket's informal list onto the eleven values.

14. [minor] decision_capture — contract#DEC-01, DEC-02, DEC-04 (RFIND-14)
    Gap: Additive schema versioning and the merge-refusal policy may be precedent-setting;
    no `doc/decisions/**` record is proposed.
    Suggested remediation target: contract / decision record (owner decision).
    Suggested fix: Ask the PM/decision-advisor whether a TDR is warranted.

## Top threats to delivery

1. The all-or-none/AC-04 contradiction (RFIND-02) can produce a proof that tests an
   unreachable state or a schema rule that contradicts the lint rule.
2. The missing code-area paths (RFIND-03, RFIND-04, RFIND-05) mean delivery will edit
   undeclared files and hit `change.paths.out-of-scope` at the gates.
3. The own-delivery claim (RFIND-06) means the ticket's "proven by the change's own delivery"
   acceptance cannot be met with the contract as stored.

## Genuine owner decision (not a contract defect)

The `irreversible` and `protected-path` owner flags are waiting on the owner's signature
(`jaiship blockers answer GH-496 1 --flag irreversible,protected-path`). This is the owner's
call and gates the merge; it is not re-raised as a contract finding.
