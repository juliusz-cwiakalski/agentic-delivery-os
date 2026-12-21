# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-614
Date: 2026-12-19
Pause Required: yes

Reader: readiness-reviewer (pre_code_read, round 1)
Contract: revision 2, bundle sha256:bb3cfbe13433edabe0372445cf2e4701d44ab0fd16e74730cd7046d03a58fa32
Tree read: a34e1cc1b (branch fix/GH-614/gate-battery-bound-and-timed-out-record, base main-tools f801a0648 per pm-notes)
Shape: phased (4 phases); flags contract, thin-coverage. Ticket GH-614 read in full from the tracker.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: FAIL
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Notes: each material gap is counted once, under the facet that owns it. RFIND-01 is also a
decision gap (OQ-02 and DEC-05 default against a fact the precheck settles by enumeration) and
RFIND-02 is also a plan-coverage gap; neither is double-counted. dod_defined reports PASS: the
Definition of Done is defined and testable, and the defects are the release boundary and blast
radius it rests on. Ticket, goal, criteria, proofs and work agree with each other line by line
(AC-01..05 each carry proofs; PH-01..04 cover every criterion). All three material findings are
disagreements between the contract and repository truth, not with the ticket.

## Reproduction

Established on this tree (reads and admitted commands):
- `packages/core/src/contracts/verify-gates.ts:173` reads `QUALITY_GATES_TIMEOUT_MS = 3_600_000`;
  `packages/cli/src/production.ts:6146` passes it as the `--quality-gates` recorder timeout through
  one `bun run check` child (`:6136`, `:6138-6148`); the handler records no elapsed time and no
  step result (`packages/cli/src/commands/verify-gates.ts:825-938`, `VerifyGatesAggregateRun`
  at `:127-132`). VFACT-01, VFACT-02, VFACT-03 hold.
- `doc/spec/features/feature-verify-gates.md:143` and `:331` state `1 800 000`.
- `package.json:23` `scripts.check` is a flat chain of 21 whitespace-token steps.
- `VERIFY_BRANCH` has four keys (`packages/core/src/config/catalog.ts:395-425`); `PRODUCTION_DEFAULTS.verify`
  is `{preflight-max-concurrent-commands: 2}`; `.jaiship/config.yaml` declares no bound key.
- `renderVerifyGatesHuman` maps every gate through `humanLineFor`, which dereferences
  `entry.citation` (`packages/core/src/domain/verify-gates.ts:1304-1311, 1336-1339`), so the
  quality-gates human path cannot render today (VFACT-06 holds).
- VFACT-07 and VFACT-08 pins are where stated. The eight cited `bun test` suites re-ran green on
  base (7, 22, 15, 15, 13, 14, 17 and 147 tests). `bun test tests/checks/operator-contract-invariance.test.ts`
  is green on base (5 pass). `bun run scripts/checks/changeset-precheck.ts` prints
  `satisfied: documentation-only, 3 changed path(s)`; `bun run scripts/checks/surface-map.ts` prints `OK`.
- Ticket state: OPEN, labels bug/change/priority:high, milestone `M6: Efficient change delivery` (VFACT-09).

Could not be reproduced from this lane (RFIND-07): the 2026-12-17 lost batteries, the battery
timings and the window counts. They live in lane records and the 2026-12-19 retrospective, no
retrospective file is in the worktree, the host state root is opened only through the typed command
that owns it, and the ticket's cited commands (`jaiship verify gates <ref> --quality-gates`,
`pnpm check`) are off the merge-base command policy, so a real battery crossing was not run.

## Spec discrepancy: 1 800 000 ms against 3 600 000 ms

Reproduced: the source constant is 3 600 000 ms and the spec says 1 800 000 ms in two places.
Judgment: the contract handles it. VFACT-01 records both readings with line evidence, the goal's
fifth in-scope item, AC-05, PROOF-09 and PH-03-S01 correct both sentences to the 3 600 000 ms floor,
and NG-04 classifies it as a documentation reconciliation with no runtime change. No doc-conformance
pin holds the old number, so the correction cannot trip the suite. The residual gap is RFIND-06:
nothing pins the corrected value, which is how the spec drifted.

## Formula (the ticket invites the readiness review to adjust it)

DEC-02's `max(3 600 000, ceil(2.5 x median(last five completed recorded durations)))` is accepted as
written. Dropping timed-out runs from the sample is what keeps the ticket's feedback loop closed,
and against the ticket's own figures the bound covers the reported loss (2.5 x 27 min = 67.5 min
against a 66-minute loaded battery). Its unstated consequence is RFIND-04.

## Findings

1. [material|major] plan_coverage — contract#decisions.DEC-05, decisions.OQ-02, goal.NG-03, proofs.PROOF-08, work (RFIND-01, `contract`)
   Gap: the plan declares no changeset, but the delivery is release-affecting by enumeration.
   `scripts/checks/changeset/classification.ts:40-46, 66-67` classifies every path outside `doc`,
   `.ai/memory`, `.changeset`, `packages/testkit`, `README.md`, `AGENTS.md` and `CLAUDE.md` as
   release-affecting and `:231-243` answers `missing-changeset` when no `.changeset/*.md` is added;
   `package.json:23` runs that precheck as step 4 of `scripts.check`. It prints `satisfied` on this
   tree only because the diff holds three change-folder paths. The contract names `.changeset` zero
   times while the contracts of GH-561, 568, 569, 571, 574, 576, 581, 591 and 595 each declare one.
   So PROOF-08's "changeset-precheck exits 0" is unreachable, PH-01 to PH-03 close green, and the
   PH-04 ts-aggregate gate fails at step 4 on a file no phase declares.
   Suggested remediation target: contract (work paths and steps, DEC-05, OQ-02, NG-03)
   Suggested fix: declare `.changeset/gh-614-<slug>-minor.md` in a phase path with an action naming
   the five fixed-group packages at minor; replace OQ-02's default and the DEC-05 sentence with the
   decision; keep PROOF-08.

2. [material|major] plan_code_area_coverage — contract#work.PH-01 paths and PH-01-S01, work.commands, facts.VFACT-08 (RFIND-02, `contract`)
   Gap: the fifth `verify` leaf turns a required suite red and the plan neither edits its baseline
   nor cites it. `tests/checks/operator-contract-invariance.test.ts:78-79` asserts that
   `captureLiveContract().configurationKeyCount` equals `CONTRACT_BASELINE.configurationKeyCount`,
   hardcoded 137 at `tests/fixtures/dispatch/operator/contract-baseline.ts:178`; its comment log
   shows each earlier leaf raising it, the last being GH-595's `verify.preflight-max-concurrent-commands`.
   `catalogPaths` (`packages/core/src/config/catalog.ts:902-913`) emits one entry per node, so
   `verify.quality-gates-bound-ms` makes 138. PH-01-S01's cited verifies cannot see it.
   Suggested remediation target: contract (PH-01 paths, PH-01-S01, work.commands)
   Suggested fix: add the baseline fixture to PH-01-S01 with "raise configurationKeyCount from 137
   to 138 and extend the comment log", and cite
   `bun test tests/checks/operator-contract-invariance.test.ts` as a PH-01 verify command.

3. [material|major] decision_capture — contract#flags, goal.interfaces.API-3, decisions.DEC-04, work.PH-02-S01 (RFIND-03, `contract`)
   Gap: the plan writes two surfaces that carry owner flags the contract leaves unconfirmed.
   `.jaiship/config.yaml:238-242` maps `packages/core/src/contracts/capsule.ts` to `data` and
   `:247-248` maps `.changeset/**` to `irreversible`; PH-02-S01 writes the first and RFIND-01's
   remedy writes under the second. `flags.active` is `contract, thin-coverage` only and
   `jaiship blockers list GH-614` reports revision 0, so no owner gate exists.
   `scripts/checks/surface-map.ts` (step 19 of `scripts.check`) reports `change.map.protected`
   through `unflaggedSurfaces` (`packages/core/src/domain/surface-map.ts:201-206`); it prints `OK`
   today only because the diff holds three change-folder paths, and `contract classify` reads the
   diff, not the write paths (`doc/guides/change-lifecycle.md:250`). The owner's four flags are
   confirmed only after the owner's answer to a gate; GH-595 shipped with `irreversible`.
   The pm-notes left these unconfirmed because the ticket declares no risk surface; the plan's own
   write paths say otherwise. Delivery stalls at the surface-map step after PH-02 with an owner-only remedy.
   Suggested remediation target: contract (flags), routed through the owner gate
   Suggested fix: the PM materializes the owner gate and gets the owner's answer for `data`
   (additive optional `elapsedMs` and `steps` on `CapsuleGatePayload`, no migration) and
   `irreversible` (the changeset), then confirms both with
   `contract classify GH-614 --confirm data irreversible --role owner` and re-runs preflight.
   A declined `data` contradicts API-3 and AC-03 and would need a redesign, not a flag removal.

4. [useful|minor] decision_capture — contract#decisions.DEC-02, goal.interfaces.API-1 (RFIND-04, `design`)
   Gap: only a run that finished under the current bound can raise the bound, so a host whose
   batteries all exceed the floor stays on the bound that loses them, and every host starts with an
   empty `quality-gates-runs.jsonl` after rollout; the only escape is a key in the protected
   `.jaiship/config.yaml`.
   Suggested remediation target: contract (DEC-02 consequences) and the spec sentence PH-03 writes
   Suggested fix: state the consequence in DEC-02; no change to the formula.

5. [useful|minor] decision_capture — contract#criteria.AC-03, goal.interfaces.API-2, decisions.DEC-04, proofs.PROOF-03, proofs.PROOF-05 (RFIND-05, `design`)
   Gap: the exit-1 handler result carries `error` only (`verify-gates.ts:342-359, 927-938`), so
   "data carries elapsedMs and steps" has no named carrier; and the `gate.outcome` key stays
   `(gateSet:verdict, headSha)` (`:885`) with duplicates appending nothing
   (`packages/adapters/src/file/capsule.ts:256`), so a repeat timeout at an unchanged head adds no
   record of its own.
   Suggested remediation target: contract (API-2, DEC-04, PROOF-03, PROOF-05)
   Suggested fix: name the carrier (`error.detail`) for the exit-1 envelope and state whether the
   record is per run or per verdict at a head.

6. [useful|minor] cross_artifact_consistency — contract#criteria.AC-05, proofs.PROOF-09, work.PH-03-S01, facts.VFACT-01 (RFIND-06, `contract`)
   Gap: AC-05 and PROOF-09 require every existing required phrase to be preserved, but the required
   phrase `runs it once as `bun run check`` (`tests/checks/doc-conformance.test.ts:4010`) describes
   the single spawn DEC-03 replaces, and only PH-03-S01 allows updating the pin; and no assertion
   pins the corrected 3 600 000 value.
   Suggested remediation target: contract (AC-05, PROOF-09, PH-03-S01)
   Suggested fix: say which reading holds for the GH517 recorder phrase, and add a required phrase
   for the 3 600 000 ms floor sentence to TC-08.

7. [useful|minor] fact — ticket GH-614, contract#facts.VFACT-09 (RFIND-07, `fact`)
   Gap: the ticket's operational figures could not be reproduced from this lane (see Reproduction).
   Suggested remediation target: none in the contract; recorded so no later reading treats them as checked
   Suggested fix: none; the mechanism is reproduced by reading and no VFACT rests on the figures.

8. [useful|nit] process — packages/core/src/domain/flag-proposal.ts:223 (RFIND-08, `process`)
   Gap: `contract classify GH-614` proposes `first-of-a-kind` from history for the change's own
   contract path; the flags note has to confirm or remove it by hand. Outside this change; recorded
   for GH-545 round 1 already; a ticket must be filed if none tracks it.
   Suggested remediation target: PM (confirm, or remove with a VFACT)
   Suggested fix: settle the proposal before the flags are next written.

9. [useful|nit] process — packages/core/src/messages/validate.ts:104, packages/cli/src/commands/context.ts:214 (RFIND-09, `process`)
   Gap: `context bundle` prints only the section index (the read was one bundle plus seven
   `context get` calls), and `review finding add-batch` is absent from `--help` and refused a
   twelve-finding round with `fallback.internal` because the `Findings` trailer joins every id on
   one line against `trailerLineMax` 100, capping a batch at nine findings. Outside this change; a
   ticket must be filed if none tracks it.
   Suggested remediation target: PM (typed tooling item)
   Suggested fix: none in this change.

Not recorded as findings: the bundle's words-per-criterion warning (93) and PROOF-04's "first
declared step" wording, which exists only after PH-02-S02; both are cosmetic and are noted here only.
