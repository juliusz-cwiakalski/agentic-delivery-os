# Readiness Review Iteration 5

Verdict: READY (recorded as `pass`)
Work Item: GH-437
Date: 2026-12-08
Pause Required: no

Reader: pre-code-reader (round 5)
Round decision, verbatim (human report):

```
review rounds allowed GH-437 round=5 reader=pre-code-reader
allowed=no material_findings=0 large=yes ceiling=3 escalation=yes
reason round 5 is past the ceiling of 3; the PM or the CEO decides between the positions, or raises the ceiling with a recorded reason
```

Round decision, verbatim (machine envelope, `review rounds allowed ... --json`), the fields that carry the answer:

```
"round": 5, "allowed": false, "ceiling": 3, "materialFindings": 0,
"largeChange": true, "escalation": true, "recorded": false
"reason": "round 5 is past the ceiling of 3; the PM or the CEO decides between the positions, or raises the ceiling with a recorded reason"
```

The tool emits no `roundEarned` key in either form. `allowed=no` is the whole round decision: the round is
refused as past the pre-code-reader ceiling of three, with escalation to the PM/CEO named. It is recorded
here rather than hidden.

Contract revision reviewed: 22
Bundle: sha256:8ffd3e11a0c149745090c41f41788bfde51e2b969990fa4b3581e52154120952 (roles: pre-code-reader; size 20214 B, 155 lines; sections ticket, goal, facts, criteria, decisions, proofs, work, flags; `missing: ticket — the tracker read was not supplied`)
Base: 197d32cab6466e82568682f2427e43fbbf174bf1 (= origin/main-tools, VFACT-22); reviewed HEAD e7de52218
Ticket: GH-437 "Classification by surface, and earned review rounds (structured change artifacts, T4)" (M6, epic 440), read from the tracker; owner comment CEO-D-201 (prep-only through dor_check)

## Why this round exists

Round 3 (`readiness-review/readiness-iter-3.md`) returned fail at revision 21 with RFIND-19 open:
PH-04 declared neither `packages/mcp/src/serve.ts` (the sole composition of the two MCP verify runtimes)
nor the two `edge.ts` verify runtime factories that AC-16's parity clause needs. The author corrected the
contract at revision 22 and resolved RFIND-19 (capsule sequence 99). The pre-code-reader ceiling of three
rounds was then spent.

The PM raised the ceiling with a recorded reason, and the tooling writes that raise as a `review.verdict`
with `verdict: pass` at iteration 4 (capsule sequence 101, artifact
`ceiling-raised: Composition omission closed in revision 22; this round confirms the delta only`), whose
landing path closes resolved findings. That makes RFIND-19's disposition a governance record rather than a
reader's judgment on revision 22. **That defect is recorded as typed blocker ref 3 and is not judged here**;
it is not a finding of this round. This round exists for one reason only: a reader's judgment on revision 22.

The PM's authorization for this confirmation is the `2026-12-08` pm-notes entry that records the raise and
states "Round 4 therefore exists only to confirm RFIND-19 closed, not to re-open the contract". This
receipt asks the tool for round 5; the tool answers `allowed=no` as quoted above, and that answer stands in
the record.

## Scope

Confirmation re-review of the revision 21 → 22 delta. Read at its locations and against source: the two new
PH-04 path declarations, the PH-04-S03 composition sentence, and the delta's own consistency. The four
round-2 items (RFIND-15, RFIND-16, RFIND-17, RFIND-18) and the twelve round-1 items (RFIND-01..12) were
confirmed closed at this same content — see below. No facet outside the delta was re-opened; the contract
was not reopened and nothing was widened.

The delta is exactly five lines (`revision`, `generatedBy`, two PH-04 path entries, one PH-04-S03 action).
Criteria, proofs, decisions, facts, goal, scope and flags are byte-identical to revision 21:

```
$ diff <revision 21> <revision 22>
3,4c3,4
< revision: 21
< generatedBy: "contract add@0.1.0"
---
> revision: 22
> generatedBy: "contract revise@0.1.0"
353a354
>         - "packages/cli/src/edge.ts"
355a357
>         - "packages/mcp/src/serve.ts"
379c381
<  ... carry the same derivation through every classifyVerifyDocument call site ...
>  ... carry the same derivation and shape input through every classifyVerifyDocument call site:
>   ..., supplying it to the two MCP verify runtimes composed in packages/mcp/src/serve.ts
>   (buildVerifyRuntime and buildGateRuntime for createToolset) and to the two CLI runtimes that
>   createVerifyCommandRuntime and createVerifyGatesCommandRuntime build in packages/cli/src/edge.ts
```

## Facet Summary

- spec_completeness: PASS — AC-16's parity clause now names a declared composition on both legs; criteria
  unchanged from revision 21 and unchanged since the round-2 pass.
- ac_quality: PASS — unchanged in this delta (byte-identical criteria); no new criterion.
- plan_coverage: PASS — PH-04's declared scope now carries AC-16: `packages/cli/src/edge.ts` and
  `packages/mcp/src/serve.ts` are declared (PH-04 paths) and PH-04-S03 names both compositions. Round 3's
  FAIL is remediated.
- test_traceability: PASS — unchanged; PROOF-16 and TC-16 still trace AC-16, and PROOF-16's predicate names
  the same four surfaces the step now declares.
- cross_artifact_consistency: PASS — ticket → contract → criteria → proofs → work align; the new path
  entries sit under the phase that serves AC-16 and the step names the same five call-site files PH-04
  already declared.
- decision_capture: PASS — unchanged; no new system or precedent-setting choice.
- system_spec_consistency: PASS — unchanged; the verify page stays in `goal.docs`, PH-04 and PH-08.
- plan_doc_update_coverage: PASS — unchanged; `doc/spec/features/feature-verify-change-and-exit-taxonomy.md`
  remains in PH-04's paths and PH-08's.
- plan_code_area_coverage: PASS — round 3's FAIL is remediated: the two compositions that must supply the
  shape input are declared, so AC-16's blast radius is explicit and no undeclared path is edited.
- dod_defined: PASS — every criterion still carries a testable proof predicate, AC-16 included.

## RFIND-19 — Remediation Verified

Verified at the remediated location, against source, not accepted on the delta's description:

| Claim at revision 22 | Source fact | Result |
|---|---|---|
| PH-04 declares `packages/cli/src/edge.ts` | contract line 354 | present |
| PH-04 declares `packages/mcp/src/serve.ts` | contract line 357 | present |
| both MCP verify runtimes are composed in `serve.ts` | `packages/mcp/src/serve.ts:190` `const buildVerifyRuntime = (`, `:229` `const buildGateRuntime = (`, `:354-358` `createToolset({ ... verify: buildVerifyRuntime(state.store, facts.cwd), gates: buildGateRuntime(state.store, facts) })` | exact |
| the two CLI runtimes are built in `edge.ts` | `packages/cli/src/edge.ts:1406` `export const createVerifyCommandRuntime = (`, `:1526` `export const createVerifyGatesCommandRuntime = (` | exact |
| the runtime types the shape input must reach live inside declared files | `VerifyArtifactToolRuntime` in `packages/mcp/src/commands/verify-artifact.ts:42` and `GateReportToolRuntime` in `packages/mcp/src/commands/gate-report.ts:65` (both PH-04 paths); `VerifyCommandRuntime` in `packages/cli/src/commands/verify.ts:60` and the gates runtime in `packages/cli/src/commands/verify-gates.ts` (both PH-04 paths); the CLI factories are called from `packages/cli/src/production.ts:3417,4234` (PH-04 path) | no undeclared path |
| the five call sites remain the right set | `classifyVerifyDocument` called at `verify.ts:112`, `verify-gates.ts:261`, `production.ts:5250`, `verify-artifact.ts:71`, `gate-report.ts:95` | exact, unchanged since round 3 |

`serve.ts` still reads no contract document (`buildVerifyRuntime` reads pm-notes and the registry), which is
exactly why it belongs in the plan: adding the shape input there is a composition change in that file, and
it is now declared. The remedy is complete at its location, and the delta introduces no new inconsistency:
the added paths carry no `edit` key like their neighbours (`production.ts`), and `edge.ts` already appearing
under PH-06 for AC-09 is the same two-phase pattern `production.ts` uses.

## Prior Findings — Closure Preserved

The sections that carry every round-1 and round-2 fix are byte-identical between revision 21 (where rounds 2
and 3 verified them closed) and revision 22 (the five-line diff above). Closure is therefore preserved by
content identity, not by assertion. Tool state (`review finding list GH-437`): RFIND-01..12 `closed`,
RFIND-15..18 `closed`, RFIND-13/14 `withdrawn`.

## New Findings (round 5)

None. Revision 22 does not fail at the remediated location and introduces no new inconsistency in the delta.

## Open items — observed, not judged

- Blockers ref 2 (`preflightPassed` stays `met:false` because `typed-block` is `skipped`) and ref 3 (the
  ceiling raise is written as a passing verdict and closes resolved findings) are open, typed, and owned.
  Neither is judged here and neither is a finding of this round.
- Question ref 1 (the owner's signature on `protected-path`) is open. Not judged here.
- The fold position at `preflight` is observed and not judged. This lane is prep-only (CEO-D-201): no
  delivery, no source edit, no git write, no commit, no pull request.

## Verdict Landing — observed after the write

`jaiship review verdict GH-437 --reader pre-code-reader --round 5 --verdict pass` answered, verbatim:

```
review verdict GH-437 round=5
verdict pass  round_earned=no
closed RFIND-19
```

The `round_earned=no` field is the `roundEarned` answer; the `review rounds allowed` form does not carry it,
the verdict does, and it agrees with `allowed=no`.

After the landing (HEAD 41a301e90, `chore(GH-437): review verdict 5 pass`), `review finding list GH-437` reads
`RFIND-19  closed  design  material  route=contract-author  settled` and
`definition of done  met  open:` — so RFIND-19 was closed by a reader's verdict on revision 22, and the DoD
gate now reads met. Blockers ref 2 and ref 3 and question ref 1 are unchanged and still open; they were not
judged and were not closed by this round.

## Notes

- The disposition of RFIND-19 by record differs between records and the projection, and the difference is
  stated rather than smoothed over: blocker ref 3 records that the iteration-4 ceiling raise closed it, while
  `review finding list GH-437` showed RFIND-19 as `resolved` with settlement `open` and the definition-of-done
  line reading `not met — open: RFIND-19` when this round read it; iteration 4's landing appended no
  `review.finding closed` event for RFIND-19. This reader's judgment on revision 22 is that the finding is remediated on its merits; the
  closing of the record follows the tool's landing path, not this sentence.
- Observation, not a finding: `review finding list` printed the next command as
  `review verdict GH-437 --reader reviewer --round 1 --verdict pass` — the reviewer seat's DoD command, not
  the pre-code-reader's. This reader does not follow it.
- Observation, not a finding: revision 22's served measures (20214 B, 155 lines) are identical to revision
  21's although the contract file grew by 367 bytes (66818 → 67185), so the bundle's byte and line measures
  describe the served projection rather than the file and cannot fingerprint a revision; the bundle's
  `revision` and hash fields do, and both read 22 here.
- Observation, not a finding: the pre-code-reader bundle again served `missing: ticket — the tracker read
  was not supplied` with `GITHUB_TOKEN` present, and the bundle serves section metadata only, so sections
  were read through `context get`.
- Observation, not a finding: `chg-GH-437-pm-notes.yaml` is untracked at HEAD e7de52218. It is a PM-authored
  artifact for a prep-only lane, not a contract artifact, and no facet reads it as delivery input.
- Round economy: the round the tool refused is the round the ceiling did not grant. The recorded verdict is
  the reader's judgment on revision 22; whether it counts belongs to the PM and the human escalation the
  reason line names, and it is not this reader's to decide.
