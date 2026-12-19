# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-608
Date: 2026-12-18
Pause Required: no

Reader: pre-code-reader, round 1 (the tool answered `allowed=yes material_findings=0 large=no ceiling=2`; no further round is earned).
Read at: 2026-12-18T23:18Z to 23:36Z UTC at HEAD `77fd6705a` on `docs/GH-608/delivery-master-plan-second-edition`, before this round's writes.
Contract: `chg-GH-608-contract.yaml` revision 3, bundle `sha256:83f9d09e67f900d3d8ff9b82dcee5455200ed25496aee99f7302988cb82610bb`; state `pre_code_read`, shape `flagged`, flags `contract`.
Plan source: `jaiship plan validate GH-608` answers `verdict=valid artifact=yaml:chg-GH-608-contract.yaml tier=full readyForDevelopment=true`.
Verdict commit: `c8acaabee` (2026-12-18T23:37:59Z). It closed RFIND-01, RFIND-02, RFIND-03 and RFIND-06, which were `resolved` and are confirmed on the evidence in the table below.
Why this round runs after delivery: the change derived the `light` shape at revisions 1 and 2, so no pre-code reading ran and the coder was its first reader. The post-code reviewer raised the material contract finding RFIND-01 in its round 1, the PM confirmed flag `contract` (commit `1871330f1`), reopened `contract`, and the author revised the proofs to revision 3 (commit `7b2a98eed`). This round therefore critiques contract revision 3 against ticket GH-608 with PH-01 (`c4fb0431d`) and PH-02 (`98f6fc155`) already landed.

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

No facet carries a material finding. Two useful findings are recorded as RFIND-07 and RFIND-08 (commit `0588eaf6a`); neither fails a facet, reopens a state or earns a further round.

## Findings

1. [useful|minor] test_traceability — chg-GH-608-contract.yaml#proofs (PROOF-01 line 65, PROOF-02 line 66, PROOF-04 line 68, PROOF-06 line 70, PROOF-08 line 72). Typed as RFIND-07.
   Gap: five of the nine command proofs are proxies that stay green on a wrong delivery, so AC-01, AC-02 and the text clauses of AC-04 are established by recorded reviewer checks and not by the gates. Established by probes run in scratch space under `/tmp/opencode/gh608/scratch*`, never in the worktree: the cmd-05 shape exits 0 on a 20-line, a reworded and a 2-line plan file; the cmd-06 allowlist exits 0 on a reworded replacement line and on an extra changed line that contains an allowlisted phrase (so "any other changed line fails" in the PROOF-02 predicate is overstated); the two suites of cmd-03 name none of the four delivered files (`git grep -l -F` for each of the four names under `tests/checks` finds nothing) and walk no directory; the forbidden-literals scan reads exactly its 286 registered docs and `doc/planning/oss-tooling/README.md` is not one of them; the cmd-09 pattern is case-sensitive.
   What keeps it non-material: this round re-ran the evidence at HEAD. The plan file equals the issue block byte for byte, merge base plus the four ticket replacements equals HEAD for each pointer file, and the four files are unchanged since `88bc01ff4`. The contract declares each limit in `notProven`.
   Suggested remediation target: contract
   Suggested fix: pin the exact text with the admitted `[git, diff]` vector, which is green on the delivered file, red on a truncated or reworded one and exits 128 on an unknown blob: `git diff --exit-code 1d00e424289a26b6435cd30c582a146efe8bd10d HEAD:doc/planning/oss-tooling/delivery-master-plan.md`, and the same form with `d55111c8093179346e111c730500216a5fa5fb92` (17-roadmap.md), `db350fefa4178bf7fc2b38286577f112e6228bb7` (structured-change-artifacts/README.md) and `f6dc99ac9c727b6e8a49aaff1220a3300e3d6781` (oss-tooling/README.md). The ids are derived from the ticket alone (the block's `git hash-object`, and merge base plus the ticket's replacements), so they are not read off the delivery. Until a pin exists, every later review round must repeat the extraction-and-compare; nothing mechanical will.

2. [useful|minor] cross_artifact_consistency — chg-GH-608-contract.yaml#decisions and #work (DEC-01 line 52, DEC-03 line 56, OQ-01 line 61, PH-01 line 77, PH-02 line 101). Typed as RFIND-08.
   Gap: revision 3 rewrote only `proofs` (capsule event 35: `sections: ['proofs']`). DEC-01 still says "the derived shape is light with no active flag" and DEC-03 still says "flags.active and flags.removed stay empty and the change derives the light shape", while `flags.active` is `["contract"]` (line 132) and the bundle header reads `shape=flagged flags=contract revision=3`. OQ-01 asks what the lane does if a check refuses a line; PH-01's pm-notes entry records "No check-refused edits", so the question is settled. The PH-01 and PH-02 verify lists and step PH-02-S01 cite only cmd-01 to cmd-04, although the phases' criteria are now proved by cmd-05 to cmd-10, which no step or phase verify cites.
   What keeps it non-material: the engine derives the shape from flags, `plan validate` reads `tier=full`, `obligation run` executes the commands the proofs cite, and lint and preflight pass at revision 3 (capsule events 36 and 37).
   Suggested remediation target: contract
   Suggested fix: one decisions-and-work revise: state the escalation (flag `contract`, shape `flagged`) in DEC-01 and DEC-03 or mark both superseded, close OQ-01, and cite the proof commands in the verify lists of PH-01 and PH-02.

## Reproduction: what was established, and what was not

Established, by command run or line read:

- Ticket GH-608 is OPEN with labels `change`, `documentation`, `priority:high` and milestone `M6: Efficient change delivery`; its body is 811 lines and carries the block at lines 85 to 728 (644 lines) and four old/new replacement pairs at lines 738 to 810.
- Ticket criterion 1: `cmp` of the block with `doc/planning/oss-tooling/delivery-master-plan.md` exits 0. Both hash to sha256 `58dac996cbeb19adabf9e0f4f6e670acc27ff1e021ef5126cb71674fa1294cdf`; 644 lines, no CR byte.
- Ticket criterion 2: for each pointer file, merge base `9ac2460e1` plus the ticket's replacements equals HEAD byte for byte; each old text occurs exactly once at the merge base and at the ticket's cited tip `460251345`, where all four files are identical to the merge base. Numstat: 17-roadmap.md +6 −4, structured-change-artifacts/README.md +2 −2, oss-tooling/README.md +1 −1.
- Ticket criterion 3: `git grep -n "every pending ticket of M3 to M6" doc/planning` returns nothing (exit 1), also case-insensitively across the repository outside `doc/changes`. The three first-edition amendment entries (base lines 223 to 255) are word-identical to the new section 11 (plan lines 546 to 577) once re-wrapping is normalized.
- Ticket criterion 4: `bun run scripts/checks/forbidden-literals.ts` exits 0 (7/7 classes, 0 violations); `bun run scripts/checks/privacy-literals.ts` exits 0 (7023 files, 0 violations). The contract's cmd-01, cmd-02 and cmd-03 exit 0 with 30, 39 and 142 passes. The whole of `tests/checks` (257 files, 2392 tests) gives 2391 pass and one failure that is environmental: `ci-baseline-parity` runs `git clone --local` into `/tmp` and the kernel refused a cross-device hardlink; the same file passes with a temp root on the worktree's device.
- Ticket criterion 5: `git diff --name-status main-tools...HEAD` names exactly the four planning files and the GH-608 change folder; no mode change, no rename. In the tracker, no issue other than GH-608 itself has moved since the lane opened; the one touch is the comment the ticket's scope asks for.
- Ticket facts: the base plan is the 297-line first edition, last changed by `32628e288` on 2026-12-15. A tracker read at 23:23Z shows 139 open issues and 74 with a milestone, the same totals as the ticket's 18:48Z read; the plan's tables place 74 tickets and the only open milestone issue not placed is GH-608 itself, created two minutes after that read, the case the ticket's assumption names. Of the first edition's 56 named issues 25 are closed and 31 open. Exactly three documents point at the plan (plus its registry entry), which reproduces the ticket's "three documents".
- Contract facts VFACT-01 to VFACT-05 all reproduce, including VFACT-03: `contract classify` in propose mode offers only `first-of-a-kind` from history and writes nothing.
- No `doc/spec/**` page references the plan in any case; no guide, overview, decision, index, `AGENTS.md`, `.opencode` or `.ai` file does. `doc/planning/**` is outside the distribution-marker enumeration, so NG-04 and DEC-04 are right.
- Every cited command is on the merge-base allowlist (`.jaiship/config.yaml` lines 216 to 223: `bun test`, `bun run scripts/checks`, three `pnpm` scripts, `git diff`).

Not established:

- The ticket's tracker read of 18:48Z cannot be replayed at that instant; it was reproduced at 23:23Z with identical totals.
- I did not run `lint change`, `preflight` or `obligation run`: they append capsule events and are not this reader's writes. I read their recorded outcomes (events 36, 37 and 57 to 65) and re-ran the cited commands raw.
- The lane's aggregate quality-gates battery was not run by me; `tests/checks` was.
- "Word for word" in AC-03 holds for every word; one em dash is a colon (base line 249, plan line 572). The plan's own note at line 577 discloses it and the ticket's scope forbids the edit. This is a property of the ticket's text and not a finding against the change.
- The status of open-items question 1 (RFIND-02) could not be read: `blockers list GH-608` prints no item while `brief change` prints the question.

## Prior findings, checked against revision 3

| Finding | Status in the typed record | What this round read |
|---|---|---|
| RFIND-01 | resolved | Confirmed on evidence. All nine required obligations are command proofs on admitted vectors; candidate runs at `f4d948a71` are PASS (events 57 to 65); base legs are red for 01, 03 and 09 and green for 02, 07 and 08 as declared. Not re-raised; RFIND-07 is a different gap (commands exist, but five are proxies). |
| RFIND-02 | resolved | Confirmed: `chg-GH-608-pm-notes.yaml` carries the `phases:` map. |
| RFIND-03 | resolved | Confirmed: notes entries name PH-01 (`c4fb0431d`) and PH-02 (`98f6fc155`) with their test results. |
| RFIND-04, RFIND-05 | accepted | Settled by the PM as out-of-scope engine defects. I read the code they touch: the quality-gates rule is fed each obligation's latest candidate run (`production.ts:5578-5596`), so the PROOF-06 base-leg ERROR cannot hold the gates red. |
| RFIND-06 | resolved | Confirmed: the comment is on the issue (2026-12-18T23:13:44Z). |

## State the PM inherits

- **The obligations are stale at HEAD.** `brief change GH-608` at `77fd6705a` reads `criteriaProved=false`: all nine obligations are `STALE: the candidate changed; the tree changed`. The runs were recorded at candidate `f4d948a71`; `packages/core/src/domain/obligation-run.ts:476-477` marks a run stale when the candidate commit or its root tree moves, and every later lifecycle commit moves both because `events.jsonl` is in the tree. This round added two more such commits (`0588eaf6a`, `c8acaabee`). The quality-gates rule requires "a fresh PASS on the current merge candidate" (`verify-gates.ts:1497-1507`), so the nine candidate runs must be repeated after the last commit and before `verify gates` and the dod guard are read. The briefing's "criteriaProved=true" was true at `f4d948a71` and is not true now.
- **Open findings:** RFIND-07 and RFIND-08 only, both raised by this round and both routed to the contract author through the PM. A finding is settled only when `closed`, `withdrawn` or `accepted`, so the definition of done is not met until a later verdict closes them. Settled: RFIND-01, RFIND-02, RFIND-03, RFIND-06 (closed) and RFIND-04, RFIND-05 (accepted).
- **Fold state:** still `pre_code_read`. The verdict records the round and moves nothing; the guard "no material finding stands" is satisfied, and `workflow next GH-608` is the PM's to run.
- **Next verdict the tool names:** `review verdict GH-608 --reader reviewer --round 2`.
- **No further pre-code round is earned.** `review rounds allowed GH-608 --reader pre-code-reader --round 2` answers `allowed=yes material_findings=1` because it counts RFIND-01, the material finding the reviewer raised in its own round 1. This round raised no material finding, so by the Definition of Ready it earns none, and none was started.
- **Flag `contract`:** `brief change` lists it as unmet with two add-ons, the pre-code reader and a consumer check at the gates.
- **This record is not committed.** The verdict commit carried `events.jsonl` only, and the reviewer's verdict writes are the only commits this reader makes. `readiness-review/readiness-iter-1.md` is untracked until the PM's commit carries it.
- For the reviewer's round 2: `obligation mutate --removal` cannot kill PROOF-02, PROOF-07 or PROOF-08 (a commit range, or a path this change never touches), and a text fault survives PROOF-01 and PROOF-02. Those survivals would be coverage findings by the tool's own rule; they are the practical face of RFIND-07.

## Decision routing

Both decisions this round surfaces are `change` class and are recorded in the change's own documents as RFIND-07 and RFIND-08: whether to pin the exact text, and how to reconcile the decisions and work sections with the escalation. Neither is precedent-setting and neither needs the owner's answer, so no pause is required and no decision record is proposed.

## Housekeeping notes, not findings

- The bundle served a section index without bodies in both the human and the `--json` form (9151 B and 60 lines measured), so the eight sections were read with eight `context get` calls. `brief change` reports this reader's read rate at 400% against a 10% target. The offline path was in use ("no resident state service is live").
- The bundle's `work` projection prints `edit: "modify"` on PH-02's four read paths. The stored contract declares them `access: "read"` with no `edit` key, which is what the schema requires of a read path, so the contract is right and the projection adds the field.
- The bundle warns `words-per-criterion` on `criteria` (49). The criteria are single Given/When/Then statements; AC-02, AC-05 and AC-06 each restate the diff scope. Noted, not raised.
- My first `add-batch` attempt was refused with `change.schema.invalid` and landed nothing: the batch verb parses with the strict contract parser, whose root must be a mapping, and my file's root was a list. A mapping with a `findings:` key is accepted. The help page does not say so.
- Two engine behaviours outside this change's scope, reported once and not raised as findings of GH-608. (1) `review rounds allowed` counts a material finding regardless of which seat raised it (`review rounds allowed GH-608 --reader pre-code-reader --round 2` answers `material_findings=1` for RFIND-01, the reviewer's), so one seat's material round opens the other seat's next round. (2) A commit that changes only the change folder makes every obligation `STALE`, because the run's tree is the candidate's root tree (`obligation-run.ts:476-477`), so each closing commit costs a full re-run of the nine candidate legs. Neither has a ticket that this reader knows of; if either is not the intended rule, a ticket must be filed.

Full log of every command and its output: `/tmp/opencode/gh608/readiness-full.log`. Raw outputs: `/tmp/opencode/gh608/` (`issue-body.md`, `block.txt`, `issues.json`, `tests-checks-all.out`). The batch input is `doc/changes/2026-12/2026-12-18--GH-608--delivery-master-plan-second-edition/.local/readiness-round-1/findings.yaml` (git-ignored).
