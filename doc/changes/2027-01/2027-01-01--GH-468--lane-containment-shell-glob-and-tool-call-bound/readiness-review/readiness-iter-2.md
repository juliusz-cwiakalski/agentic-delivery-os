# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-468
Date: 2027-01-01
Pause Required: no

Reader: pre-code-reader (readiness-reviewer). State `pre_code_read`, shape `phased`, contract
revision 10, branch `feat/GH-468/lane-containment-shell-glob`. Round 2 is a targeted re-review of
round 1 findings RFIND-01..07 against rev 10 (delta vs rev 8). Round 2 allowed by
`jaiship review rounds allowed GH-468 --reader pre-code-reader --round 2` (allowed=yes,
material_findings=2, ceiling=3). Prior record: `readiness-iter-1.md`.

## What was read and run (round 2)

- Bundle rev 10 (`jaiship context bundle GH-468 --for pre-code-reader --ref GH-468`): ticket
  section still missing (RFIND-08, accepted by PM, not re-raised). Sections `goal`, `facts`,
  `criteria`, `decisions`, `proofs`, `work`, `flags` fetched with `jaiship context get` and diffed
  against the round 1 copies.
- `jaiship plan validate GH-468` → valid, `yaml:chg-GH-468-contract.yaml`, tier full,
  readyForDevelopment true. `jaiship lint change GH-468` → verdict pass, 0 findings (warnings:
  paths not-started / bounded impact; 13 ci-mirror-missing; 4 measure: criteria 112 words, notes
  435/229/238 words). `jaiship preflight GH-468` → gates, obligations, commands pass; typed-block
  skipped (tracker unreadable, RFIND-08). `jaiship brief change GH-468` → flags
  `first-of-a-kind`, `irreversible` (unmet: a rollback plan), `protected-path` (unmet: a deep
  review); open items none.
- `jaiship contract classify GH-468 --paths <declared write paths> --json` → `escalationInputs: []`;
  `proposals` history-only where not map-matched. `jaiship message pr GH-468` → PR description
  matches DEC-06 limits wording and carries the live-probe section.
- Reproduction from round 1 stands (harness opencode v2.6.7; `read /etc/hosts` refused
  `Permission denied: external_directory`; unguarded `glob /etc/*.conf` silent; unguarded
  `shell cat /etc/hostname; echo hello` succeeded). No new live command run this round beyond
  policy-admitted reads/validations; the contract's plugin does not exist yet, so the live arm is
  a PH-02-S03 obligation, not a pre-code reproduction.
- Read: `.github/workflows/ci.yml:294-315,345-372` (`ts-typecheck`, `ts-test` running `pnpm test`),
  `package.json` (`test`, `typecheck`), `bunfig.toml` (root `.` covers `tests/**`), raw contract
  path entries (TDR-0105 and `doc/decisions/00-index.md` declared `access: read` only),
  `events.jsonl` (change.classified 14:45:20Z/14:45:33Z owner-delegated sign-offs, 14:47:06Z
  confirmation; review.verdict round 1 fail at 14:34:12Z), `doc/decisions/TDR-0105...md`
  (D-2/D-3 arms, D-5 item 1, D-6 limits, Implementation Plan 5, Verification Criteria).

## Round 1 finding disposition

- RFIND-01 (material, contract) — flags defect FIXED: `flags.active` is now `[first-of-a-kind,
  irreversible, protected-path]` (contract line 250), owner-delegated sign-offs recorded
  2027-01-01T14:45:20Z (irreversible) and 14:45:33Z (protected-path), confirmed 14:47:06Z;
  `classify --paths` escalationInputs [] and `lint change` pass. The remedy's alignment half (DEC-08
  and the flags note) was not done and is now inverted: re-raised as persistent RFIND-10. Resolved
  with note; closed by this verdict.
- RFIND-02 (material, contract) — FIXED: AC-01/AC-02/API-02/DEC-03/PROOF-01/PROOF-02 state the
  observed evaluate-input mutation (set `input.effect = 'deny'` and `input.message`; otherwise
  leave unchanged; never set allow); new AC-08 + manual PROOF-11 (`requiredForMerge: true`,
  `method: manual`) + PH-02-S03 require a real nested `opencode run` arm (refusals for
  `cat /etc/hostname` and `/etc/*.conf`, allowed `echo hello` and `**/*.txt`, short-bound cut)
  recorded in handover, pm-notes and PR description, not a CI gate. Resolved.
- RFIND-03 (useful, coverage) — ADDRESSED: PH-01 and its three steps cite `cmd-harness` plus CI
  gates `ts-typecheck` and `ts-test` (ci.yml:345 runs `pnpm test`, bunfig root `.` reaches
  `tests/behaviour/**`); step actions require running the new test file and recording the result;
  PH-02-S03 cites gate `ts-test`. Resolved.
- RFIND-04 (useful, design) — ADDRESSED: AC-03/API-03/DEC-04/PH-01-S02/implementation note require
  `AbortSignal.any([execCtx.signal, timer.signal])` forwarded to the original execute; TC-03 and
  PROOF-03 include the forwarding case. Resolved.
- RFIND-05 (useful, contract) — ADDRESSED: DEC-06 and the PR description now say tools outside the
  guard arm (`execute`, `skill`, `subagent`, `webfetch`, `websearch`) whose execute is still wrapped
  by the bound. TDR-0105 D-6 "outside both arms" reads as the shell and glob arms (D-2/D-3), with
  D-5 item 1 binding every registry tool; no contradiction in substance. Resolved.
- RFIND-06 (useful, contract) — ADDRESSED: sibling managed-worktree path now earns the absolute
  message (AC-01/PROOF-01); PROOF-05/TC-05 use the fixed inline 25-rule list with no git base read;
  AC-03/TC-03 record what became of the underlying work; DEC-03 fixes the tokenizer rule; RSK-04
  dropped (flags.risks []); TDR-0105 and `doc/decisions/00-index.md` declared read-only; criteria
  average 112 words (measure warning only). Resolved.
- RFIND-07 (cosmetic, coverage) — ADDRESSED: PH-02 declares `tests/checks/harness-lane-containment.test.ts`
  (write modify) and PH-02-S02 updates the stale #468 header comment preserving the committed-rule
  data evaluation. Resolved.
- RFIND-08, RFIND-09 — already accepted by PM (settled); not re-raised.

## New findings (round 2)

1. [material|major] cross_artifact_consistency — `chg-GH-468-contract.yaml`#DEC-08, OQ-05 default,
   `flags-owner-gates-and-open-questions` note (RFIND-10, persistent from RFIND-01)
   Gap: DEC-08 still says "Active flag as stored: first-of-a-kind. Pending owner answers, not
   active until the owner confirms: protected-path and irreversible"; the OQ-05 default says
   "protected-path and irreversible remain pending owner answers"; the note (readBy coder, pm,
   owner, reviewer) says both "remain pending the owner typed answer" and "Until the owner
   confirms irreversible, the PH-02 changeset ... lint change and the quality-gates surface-map
   check fail once it lands". Against rev 10 line 250 `flags.active: ["first-of-a-kind",
   "irreversible", "protected-path"]`, events 14:45:20Z/14:45:33Z sign-offs and 14:47:06Z
   confirmation, empty open items and `classify --paths` escalationInputs [], these statements are
   false and contradict the contract's own flags section; the note can stall PH-02-S01 or mislead
   review. Suggested remediation target: contract. Suggested fix: rewrite DEC-08, the OQ-05
   default and the flags note to state the three active flags and the recorded sign-offs/gates,
   dropping the pending-owner warnings.
   Tool escalation reported: `contract classify GH-468 --confirm contract --role pm` (reported,
   not run by the reader).

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Facet evidence:

- spec_completeness: goal/criteria address the ticket scope as quoted in TDR-0105 Context item 3
  and the PM brief (shell refusal, glob named boundary, re-sourced bound with real long-call
  fixture, contract re-expressed to the real 2.6.7 tool set); ticket text unavailable in this
  seat (RFIND-08 accepted).
- ac_quality: AC-01..AC-08 each carry concrete inputs, exact message strings, and observable
  outcomes; no overlap.
- plan_coverage: PH-01 criteria AC-01..04, PH-02 AC-05..08, PH-03 AC-05..06; every AC is covered
  by a phase; all eight criteria are joined by PROOF-01..11.
- test_traceability: PROOF-01..11 trace to AC-01..08 and TC-01..09; TC paths are declared write
  paths of PH-01 (behaviour tests) and PH-02/PH-03 (doc/release suites); PROOF-11 manual arm has
  PH-02-S03.
- cross_artifact_consistency: FAIL — RFIND-10 above. Everything else aligns (ticket → contract →
  criteria → proofs → work; PR description ↔ DEC-06; TDR-0105 verification criteria ↔ AC-08/PROOF-11;
  ts-test gate exists).
- decision_capture: decisions live in the contract decisions section with TDR-0105 recorded under
  `doc/decisions/` and indexed; the stale text in DEC-08 is recorded as RFIND-10 under
  cross_artifact_consistency rather than a routing defect.
- system_spec_consistency: currently consistent with `doc/spec/**` as a plan (PH-03 reconciles the
  pages); no contradiction introduced before delivery.
- plan_doc_update_coverage: `goal.docs` names 13 documents (4 feature pages, 3 guides, 2 decision
  records, decision index, `doc/00-index.md`, `AGENTS.md`, `.opencode/README.md`); PH-03 covers
  them all plus `.opencode/README.md`.
- plan_code_area_coverage: phases declare all paths with access and edit intent; PH-01 plugin +
  comment + 2 behaviour tests; PH-02 AGENTS.md, 4 check suites, changeset; PH-03 10 write paths +
  read-only index.
- dod_defined: criteria + proofs give a testable DoD (AC-01..08, PROOF-01..11, TC-01..09), with
  two manual proofs (PROOF-07 pre-contract probe, PROOF-11 live harness arm) recorded on the PR
  and `requiredForMerge: true`.

## Reproduction and limits

Established this round: flag state, gate classification, lint/preflight/plan validation, CI job
names, bunfig test discovery, PR description text, raw path access fields, event history. Not
established: ticket text (tracker read unavailable; RFIND-08 accepted), live plugin load (plugin
not yet delivered; PH-02-S03/PROOF-11 obligation), relative `glob` path option (OQ-02).

## Next

`@pm` reopens the `contract` state with `jaiship workflow reopen GH-468 contract --reason
RFIND-10`; `@contract-author` revises DEC-08, OQ-05 and the flags note to match `flags.active`
and the recorded sign-offs; the change re-enters `pre_code_read`. A round 3 is earned by this
round's material finding (ceiling 3): request it with `jaiship review rounds allowed GH-468
--reader pre-code-reader --round 3` before starting.
