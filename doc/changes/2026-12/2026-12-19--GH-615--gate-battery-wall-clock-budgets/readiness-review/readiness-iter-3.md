# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-615
Date: 2026-12-20
Pause Required: no

Reader: readiness-reviewer (pre-code-reader), round 3. A targeted re-review of what changed since the reviewed revision — the contract from revision 47 to 50 and the companion record TDR-0097's fourth reading — widened to every facet, because the delta again changes an interface (API-4), the scope of AC-02 and the decision DEC-03. Round 2's record is `readiness-review/readiness-iter-2.md`.

Result: RFIND-06 and RFIND-07 are adequately remediated and closed. No material finding stands. Two non-material findings are recorded: RFIND-08 (cosmetic, `fact`), the contract's landing citation of the record is one reading behind; RFIND-09 (useful, `process`), the tool behaviour behind the round 3 ceiling raise.

## Scope and reproduction

- Round request: `jaiship review rounds allowed GH-615 --reader pre-code-reader --round 3 --goal-changed true` answers `allowed=yes material_findings=1 large=yes ceiling=3` — "round 3 is earned by a material finding". Without the declaration the same read answers `allowed=no` ("the third round of a large change needs the goal or a decision to have changed in between"). The goal statement, API-4 and DEC-03 did change between revisions 47 and 50, so the declaration is true.
- Read at contract revision 50 (bundle `sha256:dfaeb0f3…`), set in `5fe6d4c1b`, on tree `7d4604313`. Round 2 read revision 47 on the tree at `db99cee4d`.
- Source delta: `git diff --stat db99cee4d HEAD -- . ':!doc/changes'` lists only `doc/decisions/00-index.md` (2 lines) and TDR-0097 (101 lines changed). No source, test, script or spec file changed, so the earlier rounds' source evidence is reused at the same source revision.
- Section deltas against the round 2 dumps: goal 15 changed lines, criteria 5, facts 23, decisions 19, proofs 30, work 106, flags 0.
- `jaiship plan validate GH-615` reads `verdict=valid artifact=yaml:chg-GH-615-contract.yaml tier=full readyForDevelopment=true`.
- Lint and preflight were not re-run. The capsule records lint with 9 of 9 gates passing at `6dbe24ea5` (event 97) and `5fe6d4c1b` (event 103), and preflight with 7 checks passing and `typed-block` skipped as noted at both commits (events 98, 104).
- Recount under the revision 50 rules, with my own marker set (`node:child_process` spawn and exec calls including `execFile` and `spawn`, `Bun.spawn`, `Bun.$`), absolute root, `import type` edges dropped, `.js`/`.mjs`/`.cjs` specifiers mapped to TypeScript sources and literal dynamic `import("…")`/`import('…')` edges followed:

  | Closure | Reached | Without a timeout |
  |---|---|---|
  | `tests/**` only, both rules | 396 | 331 |
  | Three roots (adds `packages/testkit/src/**`, `scripts/build-binary.ts`) | 407 | 342 |
  | Three roots, without the `.js` mapping | 402 | 337 |
  | Three roots, without the literal dynamic edge | 402 | 338 |

  The extension reaches 11 files, all without a timeout, and they are the same eleven VFACT-06 names; `tests/behaviour/git-adapter-committed-blob.test.ts`, `tests/behaviour/lint-change.test.ts` and `tests/checks/artifact-identity.test.ts` are among them. Five of the eleven need the `.js` mapping. The contract's own read is 375/310 → 386/321 → 381/316 → 382/318: the same shape with a narrower marker set, as VFACT-06 says ("only the check's own count binds").
- Reading differences, neither a gap: my read finds a fifth dynamic-only file, `tests/behaviour/status-spend-parity.test.ts:154` (`await import("../fixtures/telemetry")`), because `tests/fixtures/telemetry/index.ts` reaches a spawn marker only under my wider markers; the contract names four. It is inside the reach either way. My refined count of computed dynamic imports outside the reach and without a timeout agrees with the record's "at most 14, none confirmed": the six mutant suites, three golden suites and a few others.
- Every line VFACT-06 cites was read and holds: `tests/behaviour/closeout-worktree.test.ts:64`, `tests/behaviour/dispatch-lane-cap.test.ts:156`, `tests/behaviour/change-write-transaction.test.ts:177`, `tests/behaviour/watchdog-liveness.test.ts:137` (the first three name no timeout anywhere in the file), `packages/testkit/src/commit/index.ts:13` (`from "./git-repo.js"`), `tsconfig.base.json:12` (`"moduleResolution": "bundler"`), `packages/testkit/src/commit/git-repo.ts:78`, `scripts/build-binary.ts:80` and `127`.
- The round 2 record and its findings file are committed in `eeae884ff`, byte-identical to the worktree, and declared read-only in PH-06.

## Facet Summary

- spec_completeness: PASS. RFIND-06 remediated. AC-02's reach is stated on three roots, and what it leaves out is now named in three places: DEC-03's rationale, PROOF-02's and PROOF-07's notProven (bare workspace specifiers, computed dynamic imports, product-code and other-script paths — 195 and 20 test files, unconfirmed at runtime), and the record's summary ("a test that reaches a spawn only through product code or another script is outside the check and is not claimed"). The owner's acceptance of that residue rides TDR-0097, Proposed, at the pull-request review.
- ac_quality: PASS. RFIND-07 remediated: the 30 000 ms floor binds against a fixed declared baseline "never derived from the scanned tree at run time" (AC-02, API-4, DEC-03).
- plan_coverage: PASS. The PH-02 goal and its three steps carry the three roots, both resolution rules, the fixed five-file baseline, the files to remediate and the support modules as read-only roots.
- test_traceability: PASS. PROOF-07 plants a control for each resolution rule and each support root; PROOF-08 holds the baseline as check data and adds a control that rejects 20 000 ms in a non-baseline file, proving the live baseline is not tree-derived.
- cross_artifact_consistency: PASS. Ticket, goal, AC-02, DEC-03, PROOF-02, PROOF-07, PROOF-08, PH-02 and the record's summary and D-2 agree on the roots, the rules, the baseline and the residue. The one inconsistency is the landing citation, RFIND-08 (cosmetic).
- decision_capture: PASS. DEC-03 records where the scan stops and why; TDR-0097's fourth reading mirrors revision 50 and names it as its source.
- system_spec_consistency: PASS. No spec file changed since round 2.
- plan_doc_update_coverage: PASS. `goal.docs` is unchanged; PH-06 declares the round 2 artifacts read-only.
- plan_code_area_coverage: PASS. PH-02 adds `packages/testkit/src/commit/git-repo.ts`, `packages/testkit/src/commit/index.ts` and `scripts/build-binary.ts` as read-only and `tests/checks/artifact-identity.test.ts` as writable at its exact path.
- dod_defined: PASS.

## Prior findings — remediation confirmed

| Finding | Round 2 gap | Verified at revision 50 | Status |
|---|---|---|---|
| RFIND-06 | The reach stopped at `tests/**`; three files with six reproduced process-spawning or build-invoking tests stayed on the default, and no section said so | The closure extends into `packages/testkit/src/**` and `scripts/build-binary.ts` with `.js` specifier mapping and literal dynamic edges (AC-02, API-4, DEC-03, PROOF-02, PROOF-07, TC-02, TC-06, PH-02). My recount reaches the three files and eight more, all without a timeout. The residue is declared in DEC-03, PROOF-02, PROOF-07 and the record. PH-02-S02 names the files to remediate and declares the support modules read-only. | resolved, closed, settled |
| RFIND-07 | The floor's baseline was "enumerated by the scan from the tree", which admits a baseline derived at run time and a floor that binds nothing live | The baseline is fixed data in the check, five files by file, declaration and 20 000 ms value, "never derived from the scanned tree at run time" (AC-02, API-4, DEC-03, PROOF-08, TC-07, PH-02-S01, PH-02-S03); PROOF-08 adds the control that proves it. DEC-03 states why: "a run-time-derived baseline would bind nothing". | resolved, closed, settled |

## Findings

1. [cosmetic|nit] cross_artifact_consistency — contract#VFACT-14 (observed), DEC-06, OQ-01, PROOF-05, the goal's docs item, PH-05, PH-06, PH-06-S03 (RFIND-08)
   Gap: These clauses name `d4fde441e` — the record's third reading, matching revision 49 — as the last landing of TDR-0097 and its `00-index.md` row, and VFACT-14 states it as a present observation ("`git log --oneline -1` reports d4fde441e"). At HEAD that command reports `41744fcbd`: the fourth reading, which mirrors revision 50 and names it as its source, landed after revision 50 was set. It is accurate as a snapshot at revision 50's own commit and has no gate effect: both paths are declared read-only, and lint is recorded 9 of 9 at `5fe6d4c1b`. The same staleness recurred after round 1 (RFIND-03), so it will recur whenever the record is re-landed after a contract revision.
   Suggested remediation target: contract.
   Suggested fix: resolve by note, or name `41744fcbd` at the next contract write. PH-06-S03's confirmation ("committed in d4fde441e … and unchanged") is to be read as committed and unchanged by implementation.

2. [useful|minor] process — `packages/cli/src/commands/review.ts#roundsHandler` (lines 763–807) (RFIND-09)
   Gap: `review rounds allowed <ref> --reader R --round N --allow --reason T` lands a `review.verdict` with `verdict: "pass"` for (R, N) whatever the computed answer was — including a round inside the ceiling that a `--goal-changed` declaration earns with no write (`packages/core/src/domain/review-rounds.ts`, lines 86–130, read `goalChanged` only from that flag) — attributed to the reader seat; the plain read keeps answering `allowed=no` afterwards. Because a verdict's identity is (reader, round, verdict) (`packages/core/src/domain/finding-lifecycle.ts`, lines 697–735), the reader's own later `pass` for that round is an idempotent replay of the raise's event. In this change the raise is capsule event 106 (2026-12-20T03:36:14Z, commit `7d4604313`). The documented shape is not in question (`doc/spec/features/feature-finding-lifecycle.md`: a ceiling raise is a round decision).
   Suggested remediation target: process (a ticket for the tool; none known to the reader).
   Suggested fix: have `--allow` refuse, or require the declaration, when the round is inside the ceiling and earnable; carry the raise in the answer so the plain read reports it; and record the raise under the PM's or the CEO's identity rather than the reader's.

## Record

- Round 3's verdict event predates the reading. Event 106 is the PM's ceiling raise: a round 3 `pass` under the `pre-code-reader` identity at 03:36:14Z, with the artifact `ceiling-raised: …`. The reader's own `jaiship review verdict GH-615 --reader pre-code-reader --round 3 --verdict pass` (03:48:20Z) has the same identity and replayed it: it appended no verdict event, only the closures of RFIND-06 and RFIND-07 (events 109–110). The typed store's round 3 verdict therefore carries the raise's timestamp and artifact. What evidences the reading is this sequence: the round request at 03:40:49Z, the findings at 03:47:43Z (events 107–108), the verdict command's commit and this record.
- Findings: `readiness-review/readiness-iter-3-findings.yaml`, recorded by `jaiship review finding add-batch GH-615 --round 3 --reader pre-code-reader --from-file …` — commit `95cb26cd0` (RFIND-08 raised cosmetic, routed to the contract author; RFIND-09 raised useful, routed to the PM).
- Verdict: `jaiship review verdict GH-615 --reader pre-code-reader --round 3 --verdict pass` — commit `45ed9ea44`; `round_earned=no` because the command was run without `--goal-changed`; RFIND-06 and RFIND-07 closed.
- State after the round: `pre_code_read`. The guard "no material finding stands" is met; no material finding is open.
- Open, both non-material: RFIND-08 (cosmetic) and RFIND-09 (useful). The finding list reads "definition of done not met open: RFIND-08, RFIND-09" until each is resolved or accepted.
- Next: `jaiship workflow next GH-615` (the PM).
- This record and the findings file are untracked in the lane worktree: `jaiship commit GH-615 --wait-ms 120000` refuses `commit.staging-blocked-untracked` (2026-12-20T03:49:37Z), because a standalone commit stages declared phase paths only and the contract declares no round 3 artifact. The reader edits no contract and runs no git command; the PM lands both files, as `cef33375e` and `eeae884ff` landed the earlier pairs.

## Notes that are not findings

- The escalation a material `contract` finding earns is the `contract` flag, which this change already carries (confirmed at classification), so round 2's RFIND-06 left nothing owed.
- Open items carried from the earlier rounds, unchanged: `.changeset/**` matches the surface map's `irreversible` pattern, so the owner's irreversible sign-off is needed before completion; the unconfirmed owner-role flag proposals remain for the owner; the owner's acceptance of TDR-0097, and with it of the declared residue, takes place at the pull-request review.
