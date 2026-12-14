# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-519
Date: 2026-12-13
Pause Required: no

## Scope of this round

Targeted re-read of the revision-9 delta against the round-1 findings, not a full
re-read. Base `5814453f6`; current head `2deb4e2b9`; the branch diff versus base is
the change folder only. Round 1 read contract revision 3 (`7e4761504`). Bundle read
at `revision=9 bundle=sha256:bcfab39befead19d733627ae62fd1d40e35db73424b2715805e337ddf8d1e5a8`,
shape `phased`, flags `contract, thin-coverage, protected-path, irreversible`.
`jaiship review rounds allowed GH-519 --reader pre-code-reader --round 2` ->
`allowed=yes material_findings=2 large=yes ceiling=3`.

Delta between revision 3 and revision 9: only AC-03, AC-05, DEC-06, PH-01's title,
goal and steps, PROOF-05, the PROOF-08 split and PH-02's paths changed. AC-01,
AC-02, AC-04, AC-06, AC-07, the goal.docs list, the non-goals (NG-01..NG-04), the
flags and the closed executor enum are byte-identical to revision 3 (diff of the
`goal:`..`facts:` blocks).

## Reproduction (targeted, read-only)

- `gh issue view 519` -> OPEN, labels change/priority:high/agent-improvement,
  milestone M6; four scope items and five ACs read and mapped to AC-01..AC-07.
- `git grep run_mode` in `.opencode/agents/runner.md` and `.ados-claude/agents/runner.md`
  -> 2 occurrences each; the base runner is still background-capable.
- `.opencode/agents/pm.md` permissions list carries no `edit` action on base
  (round-1 evidence, unchanged by the contract-only branch).
- `grep permissions: .ados-claude/agents/pm.md` -> 0; `grep action: ...` -> no rule
  block; the generated pm.md head carries the fixed `allowed-tools` list
  (Read, Write, Edit, Glob, Grep, Bash, WebFetch, mcp__*).
- `.changeset/gh-519-seat-hardening-minor.md` -> absent (expected before delivery).
- `jaiship plan validate GH-519` -> `verdict=valid artifact=yaml:chg-GH-519-contract.yaml
  tier=full readyForDevelopment=true`.
- `jaiship context get GH-519 --section ticket --role pre-code-reader` ->
  `change.schema.invalid: the ticket section is not served in this bundle` (RFIND-05).

## Per-finding disposition

- RFIND-01 (contract/material) — WITHDRAWN. PROOF-05 is now `expectedOnBase: red`
  with the regenerated-definition and changeset arms; the green invariance and scan
  arms moved to PROOF-08 (`expectedOnBase: green`, recorded at revision 4); TC-08
  names the existing `tests/checks/contract-plugin-current.test.ts`. The residual
  truthfulness defect in PROOF-05's pm arm is raised as RFIND-06.
- RFIND-02 (contract/material) — WITHDRAWN. PH-01's title, goal and both steps are
  the `@toolsmith` dispatch; S01 states "the coder runs no step of this phase that
  edits a definition"; DEC-06 matches the work and keeps the closed executor enum.
- RFIND-03 (contract/useful) — WITHDRAWN. PH-02 declares
  `tests/checks/agent-declaration-surface.test.ts`.
- RFIND-04 (contract/useful) — WITHDRAWN. AC-03 and PROOF-03 pin the whole-definition
  literal scan (`run_mode`, background mode, `.pid`, any log-tail or kill follow-up),
  the repository's negated-sentence exemption, and a status of SUCCESS or FAILED
  only, with no `RUNNING` and no running-only nullable field.
- RFIND-05 (process/useful) — STILL OPEN. The bundle still reports
  `missing: ticket — the tracker read was not supplied`, and `context get --section
  ticket` still refuses `change.schema.invalid`; ticket coverage was auditable only
  against the live tracker.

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

## Findings

1. [material|major] test_traceability, system_spec_consistency — `chg-GH-519-contract.yaml`#proofs PROOF-05 (AC-05) / #work PH-01-S01 / TC-08
   Gap: PROOF-05's red arm requires "the regenerated `pm.md` carries the edit boundary
   and the seeded range allow". The generator cannot produce that text:
   `scripts/build-claude-plugin.sh:265-303` (`transform_agent_frontmatter`) emits a
   fixed frontmatter (header, name, description, model, `allowed-tools`) and
   `:409-415` appends only `extract_body` output, so the source `permissions:` block
   is never copied. On the current tree `.ados-claude/agents/pm.md` has zero
   `permissions:` entries and a fixed `allowed-tools` list that includes `Edit` and
   `Write`; `doc/spec/features/feature-claude-plugin-generation.md:47,86` documents
   exactly that transform. PH-01-S01 plans the fourteen edit rules and the seeded
   allow only in pm.md's frontmatter, and PH-02 does not touch the generator (its
   paths omit `scripts/build-claude-plugin.sh`). The required-for-merge proof
   therefore cannot pass as written, and its base-red arm would only be red because
   the asserted text never exists.
   Suggested remediation target: contract
   Suggested fix: split PROOF-05's pm arm to what the generated file actually carries
   (the body no-direct-implementation rule and, if wanted, a body sentence stating the
   boundary and the seeded allow), and keep the edit-boundary proof on the source
   `.opencode/agents/pm.md` permissions list (PROOF-01 already does); or declare the
   generator change in scope with its path, its spec update and its own proof.
   New record: RFIND-06.

## Regression checks

- AC-01, AC-02, AC-04, AC-06, AC-07, the goal.docs list and NG-01..NG-04 are
  byte-identical to revision 3; no regression.
- Flags unchanged: `contract`, `thin-coverage`, `protected-path`, `irreversible`;
  removed none; RSK-01..03 intact.
- Owner gate: the protected-path/irreversible signature question still stands in
  `chg-GH-519-open-items.yaml` (askedAt 2026-12-13T13:55) for the owner; the change
  arm carries no blocker. Merge-time gate, not a DoR input.
- State stanza, CLI-invocation block, commit path and workflow fold are preserved by
  NG-02 and PH-01's goal ("with the commit path, the workflow fold, the state stanza
  and the CLI-invocation block unchanged"); no new CLI verb.
- Out of scope preserved: NG-01 and the delivery request state that nothing from
  #517, #518 or #520 is absorbed and no authority, permission, merge or
  decision-policy change lands beyond the seat definitions.
- Note (not a finding): the Claude plugin's only permission surface is the fixed
  `allowed-tools` list (Edit/Write included); the contract's honest limit (NG-03)
  covers the OpenCode harness, not the generated Claude plugin, so no page claims the
  generated plugin enforces the boundary.

## Verdict

One material finding stands (RFIND-06); the DoR gate is not satisfied. Reopen
`contract` with `jaiship workflow reopen GH-519 contract --reason RFIND-06`, revise
PROOF-05 (or declare the generator change), and request the earned round through
`jaiship review rounds allowed`.
