# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-618
Date: 2026-12-20
Pause Required: no

Reader: pre-code-reader, round 1. `jaiship review rounds allowed GH-618 --reader pre-code-reader --round 1` answered `allowed=yes material_findings=0 large=no ceiling=2 escalation=yes reason round 1 runs for every flagged or phased change`. Bundle: `jaiship context bundle GH-618 --for pre-code-reader --ref GH-618` at `revision=13 bundle=sha256:8b019dc10748a0a725e08b25a9f4559618a7580f9cf6bc4d4c7a703d02d60a52`, `shape=flagged flags=contract state=pre_code_read`; the bundle reported `missing: ticket — the tracker read was not supplied` and the ticket body and comments were loaded with `gh issue view 618`. Contract: `doc/changes/2026-12/2026-12-20--GH-618--delivery-master-plan-third-edition/chg-GH-618-contract.yaml` revision 13. Head at read: `b243cb98b71b800dcd45a61c32a6c54c93d0c63b`; base `main-tools` `05062908fbed1a12ac87c55664f4a448fbde03ef`; branch `docs/GH-618/delivery-master-plan-third-edition`. This reading is required because flag `contract` is active (shape flagged) after review round 1.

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

No facet carries a material finding. Two useful findings are recorded as RFIND-03 and RFIND-04 in `review.findings.raised` commit `a5fc69d4ce1c449a2248d894932e338b79c279d8`; neither fails a facet, reopens a state, or earns a further round.

## Findings

1. [useful|minor] contract — `chg-GH-618-contract.yaml#decisions`, `#facts`, `#notes`, `#work` (DEC-01 line 53, DEC-04 line 59, VFACT-01 line 37, classification-note line 154, PH-01/PH-02 verify lists lines 117/131). Typed as RFIND-03.
   Gap: Revision 13 rewrote the proofs, but DEC-01 still says "the derived shape is light with no active flag"; DEC-04 and VFACT-01/the classification note still say `flags.active`/`flags.removed` stay empty and the PM removes the history-sourced `contract` flag with `contract classify --remove contract`; `flags.active` is `["contract"]` (line 150), the bundle header reads `shape=flagged flags=contract`, and the capsule's `contract.classified` event (revision 9) records "confirmed contract; removed none". The PH-01/PH-02 verify lists and steps cite only cmd-01..cmd-06 while the revised proofs cite cmd-17, cmd-18, cmd-19 and cmd-27. Same class as GH-608 readiness RFIND-08, which was accepted as useful.
   What keeps it non-material: the engine derives the shape from flags (`shape=flagged`), `plan validate` reads `verdict=valid tier=full readyForDevelopment=true`, `obligation run` executes the commands the proofs cite, and `lint change`/`preflight` pass at revision 13.
   Suggested remediation target: contract
   Suggested fix: one contract revise reconciling DEC-01, DEC-04, VFACT-01, the classification note and the phase verify lists with the active `contract` flag and cited proof commands, or mark the superseded decisions/notes superseded.

2. [useful|minor] contract — `chg-GH-618-contract.yaml#criteria` AC-04 line 33 and `#proofs` PROOF-13..15 lines 80-82. Typed as RFIND-04.
   Gap: AC-04 names `bun run scripts/checks/forbidden-literals.ts` and `bun run scripts/checks/privacy-literals.ts` among commands that must exit 0, but no command definition or proof obligation cites them; PROOF-13..15 cite only the three `bun test` suites cmd-01..cmd-03, and no step or phase verify names the scanner scripts. Both scanners were run this round and exited 0; the suites import the scanners and pass.
   What keeps it non-material: the criterion holds on the current tree, the suites exercise the scanners, and preflight passed; material only if a scanner could fail while the three suites stay green and no other gate reads it.
   Suggested remediation target: contract
   Suggested fix: add command definitions and proof obligations for the two scanner commands, or narrow AC-04's command list to the proved suites and state that the suites exercise the scanners.

## Reproduction — what was established, and what was not

Established, by command run or line read:

- **Ticket and owner comment.** `gh issue view 618 --json number,title,body,comments,labels,state,milestone` shows OPEN, milestone `M6: Efficient change delivery` (#7), labels `documentation`, `change`, `priority:low`; body carries the ten-item 2026-12-19 order with reasons and rules and the three-row metrics table (35.0 / under 10, 980 / under 150, 13 of 22 / under 1 in 4); owner comment of 2026-12-20 adds GH-627, GH-628, GH-629, GH-630, preferred order GH-627 then GH-628, GH-629 alongside GH-630, GH-630 after GH-611, and lists them after the ten items with the tracker canonical for priority.
- **Tracker facts.** `gh issue view 627` is CLOSED (closedAt 2026-12-20T13:30:49Z); GH-628, GH-629 and GH-630 are OPEN; GH-618 is OPEN. Contract VFACT-07 reproduces.
- **Base state.** `git show main-tools:doc/planning/oss-tooling/delivery-master-plan.md` has 0 occurrences of GH-611/614/615/616/617/627/628/629/630 and reads `(second edition, 2026-12-18)`; VFACT-02 reproduces at base `05062908f` (the ticket cites the earlier tip `51506dea5`, also lacking them).
- **Delivered plan and snapshot.** `git diff --no-index --exit-code expected-delivery-master-plan.md doc/planning/oss-tooling/delivery-master-plan.md` exits 0. `git diff main-tools...HEAD -- doc/planning/oss-tooling/delivery-master-plan.md` touches only the status line (third edition, 2026-12-20) and sections 1, 2, 6 and 11; title, ten lines, sections 3, 4, 5, 7, 8, 9, 10, 12 and existing 6.2-6.6 tables/lines are byte-identical. Content audit against GH-618 and the 2026-12-20 owner comment: all ten items present in order (GH-616, GH-617, GH-611, GH-585, GH-614, GH-615, GH-582 with GH-596 after, GH-597, GH-594, then existing M6 order unchanged), each with its measured reason and rule; both rules recorded; metrics 35.0/under 10, 980/under 150, 13 of 22/under 1 in 4 with 29 hours and 14 lanes and the re-ranking statement; existing 2026-12-17/18 table intact; GH-628, GH-629, GH-630 listed after the ten items and before the existing M6 order with GH-627 delivered and tracker canonical; section 11 has the 2026-12-20 third-edition amendment naming the owner note and all four tickets.
- **Contract revision 13 root-cause check.** All 24 proof obligations are `method: command`; no manual proof remains; every command definition declares `expect: {exit: 0}` and no `expect.exit 1` remains. PROOF-01..08, 10, 16..22 cite cmd-19 (snapshot equality); PROOF-09 cites cmd-27 (absence of old status marker); PROOF-11..15 and 23..24 unchanged. `jaiship obligation run GH-618 --leg candidate --id PROOF-01|09|16` → PASS (exit 0, result exit 0); `--leg base --id PROOF-01|16` → FAIL (snapshot absent on base, red as declared); `--leg base --id PROOF-09` → FAIL (exit 1, old marker matched, red as declared). This fixes the RFIND-02 candidate-fail root cause and, by snapshot-vs-reverted-plan sensitivity, addresses RFIND-01.
- **Tooling gates.** `jaiship lint change GH-618` → verdict pass (warnings only: ci-mirror-missing on verify commands, criteria average 110 words). `jaiship plan validate GH-618` → `verdict=valid artifact=yaml:chg-GH-618-contract.yaml tier=full readyForDevelopment=true`. `jaiship preflight GH-618` → `verdict=pass checks=8 misses=0`; the three `bun test --timeout 60000` commands exited 0 in preflight, as did cmd-04..06, cmd-17..19 and cmd-27. `bun run scripts/checks/forbidden-literals.ts` and `bun run scripts/checks/privacy-literals.ts` exited 0. VFACT-03..06 reproduce (pm-notes milestone/branch, no doc/spec reference, four test files present, plan registered at `scripts/checks/forbidden-literals.registry.json:276`, doc/planning outside the distribution guard).

Not established (gaps, never assumptions):

- The underlying 2026-12-19 delivery retrospective report itself is outside the repository; the values were verified against the ticket body and the delivered plan, not the retrospective source.
- `jaiship obligation mutate --removal` is allowed only to the `reviewer` role, so this seat did not run it; reviewed evidence is the candidate PASS and base red for the snapshot command. Removal re-verification belongs to reviewer round 2 (RFIND-01 resolution note).
- The full aggregate `pnpm check` battery was not run here (the lane quality-gates phase owns it); the cited suites and scanner commands were run and exit 0.
- Obligation gate runs executed at candidate `b243cb98b`; the review commit (`a5fc69d4`) and verdict commit move the tree, so the candidate legs will be stale until the PM re-runs them before the quality-gates/DoD read.

## Prior findings checked

- RFIND-02 (reviewer round 1, material contract): resolved. Confirmed fixed at revision 13: the 17 previously failing proofs now cite exit-0 cmd-19; candidate PROOF-01/16 PASS, base red, preflight obligations check pass.
- RFIND-01 (reviewer round 1, material coverage): resolved in the typed record and same root cause fixed; removal mutation re-verification is the reviewer's round 2 step. Its resolution does not conflict with this READY round.

## Decision routing

Both surfaced items are `change` class and recorded as RFIND-03/RFIND-04 routed to `@contract-author`; neither is precedent-setting and neither needs human input. No `needs_human_input` item exists, so Pause Required stays no. No decision record is proposed.

## Gate result

READY — no facet carries a material finding and no pause flag exists (0 material, 2 useful, 0 cosmetic; all facets PASS). Findings commit: `a5fc69d4ce1c449a2248d894932e338b79c279d8`; verdict commit: `d485f0834` (`jaiship review verdict GH-618 --reader pre-code-reader --round 1 --verdict pass`, which closed RFIND-01 and RFIND-02 as settled). The `workflow` state remains `pre_code_read`; the guard "no material finding stands" is satisfied and `jaiship workflow next GH-618` is the PM's next step. This readiness record is untracked; per this reader's role the review-family writes commit `events.jsonl` only and the PM carries `readiness-review/readiness-iter-1.md` in a later commit. Remaining findings: RFIND-03 and RFIND-04 useful, routed to `@contract-author`, to settle before Definition of Done; definition-of-done is not met while any finding stays open. No source, plan, contract, or pm-notes file was modified by this seat.
