# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-519
Date: 2026-12-13
Pause Required: no

## Scope of this round

Targeted delta re-read of contract revision 13 against the revision-9 round-2 read,
not a full re-read. Base `5814453f6`; head `b48d0be97`; branch
`feat/GH-519/harden-delivery-agent-seats`. Bundle read at
`revision=13 bundle=sha256:e94234e1cf4ffff53831374f3026162433dd4cc0fce716c14b98706d0fe313ea`,
shape `phased`, flags `contract, thin-coverage, protected-path, irreversible`.
Round 3 is the recorded ceiling:
`jaiship review rounds allowed GH-519 --reader pre-code-reader --round 3 --goal-changed`
-> `allowed=yes material_findings=1 large=yes ceiling=3 escalation=yes`.

Delta revision 9 (`38158c5a8`) -> 13 (`b48d0be97`): only AC-05, one added DEC-08,
PROOF-05, and PH-03's goal, paths and steps changed. Everything else in the YAML is
byte-identical, including AC-01/02/03/04/06/07, VFACT-01..11, DEC-01..07, OQ-01/02,
PROOF-01..04/06..08, TC-01..08, PH-01/PH-02, the flags, goal.docs and NG-01..04.

## Reproduction (targeted, read-only)

- `gh issue view 519` -> OPEN, labels change/priority:high/agent-improvement,
  milestone M6; the live ticket still carries the four scope items and five ACs read
  in round 2 (PM edit/write boundary, range-gate allow, foreground-only runner thin
  committer, regenerate `.ados-claude/` and pass the checks).
- `scripts/build-claude-plugin.sh:283-303` (`transform_agent_frontmatter`) emits the
  generated header + `name` + `description` + `model` + a fixed `allowed-tools` list
  (Read, Write, Edit, Glob, Grep, Bash, WebFetch, mcp__*) and no `permissions:` block;
  `:410-414` writes that transform then `extract_body` unchanged. The premise of
  RFIND-06 and of DEC-08 is confirmed.
- `.ados-claude/agents/pm.md`: 0 `permissions:` lines, 0 "lock or tool refusal";
  `.ados-claude/agents/runner.md`: 11 base `run_mode|background|.pid` hits;
  `.ados-claude/agents/committer.md`: no no-preflight rule (the single "preflight"
  hit is the generic CLI family list). `.changeset/gh-519-seat-hardening-minor.md`
  is absent. All three base-red arms of AC-05 hold on the current (base) tree.
- `.changeset/config.json` fixed group is exactly `@delivery-os/core`,
  `@delivery-os/adapters`, `@delivery-os/cli`, `@delivery-os/mcp`,
  `@delivery-os/opencode`; the five-package changeset arm is the repository's
  declared fixed group (`testkit` excluded).
- `doc/spec/features/feature-claude-plugin-generation.md:47,86` (F-3 and Build
  Internals) states the fixed `allowed-tools` list and the transform; the page is
  declared in PH-03 with `access: read` and the default `edit: modify`.
- `jaiship plan validate GH-519` -> `verdict=valid
  artifact=yaml:chg-GH-519-contract.yaml tier=full readyForDevelopment=true`.
- `jaiship context get GH-519 --section ticket --role pre-code-reader` ->
  `change.schema.invalid: the ticket section is not served in this bundle`
  (RFIND-05 still reproduces; the ticket was read through `gh issue view 519`).
- `jaiship contract show`'s human render prints `## goal none` while `--json` and
  the YAML carry the full goal; the goal was read from the YAML. This is a CLI
  text-renderer defect outside this change's scope, recorded once as RFIND-07
  (process/useful) with a ticket required.

## Prior finding disposition

- RFIND-06 (contract/material) — WITHDRAWN. Revision 13 does what the finding asked:
  AC-05 and PROOF-05 now prove the regenerated *prompt bodies* of
  `.ados-claude/agents/pm.md`, `runner.md` and `committer.md` and the one minor
  changeset, with both arms red on the base tree; PROOF-05's `notProven` states the
  truthful limit (the generated plugin mirrors the prompt body, carries the fixed
  `allowed-tools` list with no `permissions:` block, and the seat permission block
  and seeded allow are an OpenCode-harness carrier); DEC-08 records the carrier
  limit; PH-03 declares `doc/spec/features/feature-claude-plugin-generation.md` and
  reconciles the body-only mirror there. The generator evidence at `:283-303` and
  `:410-414` confirms the corrected proof is passable and true.
- RFIND-05 (process/useful) — STILL OPEN, left as recorded. The bundle still reports
  `missing: ticket — the tracker read was not supplied`, and `context get --section
  ticket` still refuses `change.schema.invalid`. It is not material: ticket coverage
  was audited against the live tracker.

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

## Findings

1. [useful|minor] process — `packages/cli/src/output/contract-text.ts:113`
   Gap: `jaiship contract show` renders `## goal` / `none` although the goal exists.
   `sectionBody("goal", ...)` passes the string `sections.goal` to `goalLines`,
   which accepts only a record, so the unbounded render drops the statement while
   `--json` serves it. This is outside GH-519's declared scope; no known ticket
   tracks it, so a ticket must be filed. It fails no facet.
   Suggested remediation target: product backlog (not this change).

The only material finding, RFIND-06, is withdrawn; RFIND-05 remains open and
useful, as recorded, and fails no facet.

## Regression checks

- AC-01, AC-02, AC-03, AC-04, AC-06 and AC-07 are unchanged by the 9 -> 13 diff; the
  ticket -> criteria -> proofs -> work mapping is intact.
- PROOF-01..04 and PROOF-06..08 are unchanged; PROOF-08 keeps its honest
  `expectedOnBase: green` invariance/scan arm, recorded at revision 4.
- Flags unchanged: active `contract, thin-coverage, protected-path, irreversible`;
  removed none; RSK-01..03 intact.
- Owner gate unchanged: `chg-GH-519-open-items.yaml` still carries the
  protected-path/irreversible signature question (askedAt 2026-12-13T13:55) and
  `blockers: []`; it is a merge-time gate, not a DoR input.
- State stanza, CLI-invocation block, commit path and workflow fold are preserved by
  PH-01's unchanged goal ("with the commit path, the workflow fold, the state stanza
  and the CLI-invocation block unchanged") and by NG-02; no new CLI verb.
- Out of scope preserved: NG-01 and the delivery request still state that nothing
  from #517, #518 or #520 is absorbed and no authority, permission, merge-policy or
  decision-policy change lands beyond the seat definitions.
- Plan code-area and doc-update coverage: PH-03 now declares the plugin generation
  spec path, and goal.docs keeps the three pages the change updates.

## Verdict

READY. No facet carries a material finding and no pause flag exists; the round
closes `pass`. The open findings are RFIND-05 (process/useful, pre-existing) and
RFIND-07 (process/useful, out-of-scope tool display); the tool's "definition of done
not met" line is the open-useful projection and fails no facet. RFIND-06 is
withdrawn.
