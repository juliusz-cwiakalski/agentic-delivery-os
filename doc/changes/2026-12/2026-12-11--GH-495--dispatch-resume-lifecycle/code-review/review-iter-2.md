# Independent local review — GH-495, round 2 (targeted re-review)

- Mode: local (ADOS pipeline), reader `reviewer`
- Work item: GH-495 — Dispatch/resume lifecycle
- Branch: `fix/GH-495/dispatch-resume-lifecycle` @ `5c88e5a30` (delivery complete)
- Base: `main-tools` @ `9b90f3484992705b9836ece7837879bca6233449`
- Round 2 is earned by the round-1 material finding (RFIND-14). Contract unchanged (revision 35; no `chg-GH-495-contract.yaml` diff since round 1).
- Reviewed at: 2026-12-12

## Round verdict

**PASS** — `jaiship review verdict GH-495 --reader reviewer --round 2 --verdict pass`

- No new findings this round.
- RFIND-14 (material), RFIND-15 (useful), RFIND-17 (useful) all **verified fixed**; they close on this verdict.
- Definition of done: met once the verdict settles the three.

## Fix verification (each against code + test, red-before-green)

### RFIND-14 — server-only match now refuses (unconfirmed), never parks — FIXED
`packages/adapters/src/harness/opencode.ts`. `exactIdentityTargets` now returns
`{ targets, matched }`: `matched = matches.length > 0` counts **every** exact-identity match
(including a server-shaped one), while `targets` still filters out every server-shaped pid.
`terminate` reports `reaped: matched`. A server-only match therefore answers
`{ terminated:false, escalated:false, reaped:true }`, which `production.ts:6551`
(`reaped ? confirmed:false : absent`) composes as the **unconfirmed** stop → parks nothing.
No server-shaped pid is ever signalled (group peers still exclude `isServerShapedArgv`).
New case **TC-PEAK-022c** seeds only `opencode api --session session-1 --title ticket-GH-239`,
asserts `toEqual({terminated:false,escalated:false,reaped:true})`, zero signals, server alive,
and no `peak-window` park. Red on round-1 HEAD (`reaped` was `targets.length>0` → `false`).
Absent (no match) still → `reaped:false` → absent → park (AC-05 unchanged); accepted-by-none
still → `reaped:true` → refuse. No regression.

### RFIND-15 — refused worktree-record append is disclosed, not silent — FIXED
`packages/core/src/app/dispatch.ts`. `appendDispatchLaneWorktree`'s result is captured
(`laneWorktreeAppendFailed`) and joins the attempt's reserved evidence block as
`lane-worktree:append-failed` beside `lane:append-failed`; a refused append never aborts the
dispatch. The evidence member is an open bounded string, so no closed vocabulary / invariance pin
changed. New case in `dispatch-worktree-lifecycle.test.ts` refuses only
`dispatch.lane-worktree` appends: the run completes (`ok:true`), the session spawns in the
provisioned worktree, zero worktree records exist, and the attempt's `evidenceRefs` carries
`lane-worktree:append-failed`. Red on round-1 HEAD (the result was discarded → no ref).

### RFIND-17 — failed park release is disclosed, merge still merged — FIXED
`packages/cli/src/commands/merge.ts`. On a `merged` outcome the command reads
`releasePeakParks(ref)`; `released === false` adds the bounded warning
`merge.park-release-failed: …` to `MergeSuccess.warnings`, which `outcomeFromResult`
(`packages/cli/src/index.ts:586`) carries onto the success outcome and the delivered warning
channel renders to **stderr** (never into the JSON envelope). The landed report is unchanged, the
park stands, the merge still reports `merged`. An absent act (`undefined`) and a no-park release
(`{ok:true,released:0}` → `true`) emit no warning. New case in
`merge-production-composition.test.ts` refuses only the park append after the landing: merge exit
0, `data.result: merged`, the seeded park byte-unchanged, and `merge.park-release-failed` on
stderr. Red on round-1 HEAD (boolean ignored → no warning).

## Re-attack of the changed surfaces (no new findings)

- **`dispatch-parity-stall-loop`**: `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts`
  → **32 pass / 0 fail** (matches the coder's report). The `reaped` change is safe there because
  the stall loop only reads `terminated.value.reaped` inside the `terminated === true` branch
  (dispatch.ts:2455), where old and new `reaped` agree.
- **Exact-identity / group decision**: unchanged except the return shape; `targets` still excludes
  server-shaped pids, `groupHoldsServer`/`groupPeers` still drive the group-content decision, the
  shared-server-survives and clean-group-group-signalled cases still pass (isolation 6/0).
- **`reaped` consumers**: production park stop (6551), production stop adapter (6677), and the two
  stall-loop evidence sites (2459, 2584) — only the park stop's `!reaped → absent` branch is
  behaviour-relevant, and it now answers correctly for the server-only shape.
- **Warning channel shape**: success `warnings` → stderr (entrypoint.ts "never into the envelope");
  `--json` stdout stays clean and parseable (the RFIND-17 test parses the envelope from stdout and
  reads the warning from stderr).
- **Docs / test-spec rows**: the six pages now state `lane-worktree:append-failed`,
  `merge.park-release-failed`, and the server-only `reaped:true` unconfirmed-stop clarification;
  TC-PEAK-022c, RFIND-15 and RFIND-17 rows are present in the two test-specs. Doc-conformance green.

## Gates (all green)

`pnpm typecheck` clean; `dispatch-peak-isolation`+`dispatch-worktree-lifecycle`+`merge-production-composition` 47/0;
`dispatch-peak-watch`+`dispatch-peak-production`+`dispatch-production-worktree`+`dispatch-resume-recovery` 41/0;
`dispatch-stop-*` (6 suites) 25/0; `worktree-seam-house-style`+`merge-landing`+`harness-opencode-resume-stream` 36/0;
`dispatch-contract-invariance`+`content-inventory`+`port-contract-inventory`+`event-state-additivity`+`cross-repository-contract`+`doc-conformance` 153/0;
parity-stall-loop 32/0. `scripts/lint-commit-range.sh --base main-tools` → **PASS** (103 commits, 0 offending).
Invariants hold: lease-first (1120→1205→1232→spawn) unchanged, no blind retry, no force path, one typed
write per state change; no authority/permission/merge-policy/decision-policy change, no event hand-edit.

## Observations (not findings)

- **Reserved-block count is internally consistent, but a pre-existing omission remains.** The docs
  now say "six delivered disclosures … ten of sixteen" (was five / nine). The reserved block in
  `dispatch.ts:1487-1503` actually holds **seven** single-value refs — the six listed **plus
  `seat-binding:append-failed`** — so the true maximum is eleven, not ten. This off-by-one
  predates GH-495 (GH-422 added `seat-binding:append-failed` without counting it; the base already
  read five/nine against six/nine-of-…); GH-495 incremented the count consistently. It is doc-only
  and harmless — the runtime slice is 16 and 11 < 16, so "a disclosure is never truncated away"
  still holds. Flagged for a future doc pass; not raised as a finding because it is pre-existing
  and would block an otherwise-correct change over a pre-existing nit.
- **Commit attribution hygiene**: the three fixes' code landed in `c82c13560` (the RFIND-14 resolve
  commit) because the primitive's whole-tree staging swept them in; `4bfed4d16`/`b17b5b09e` carry
  only the resolution events. Documented in the pm-notes remediation entry; passes the range gate;
  no effect on the delivered artifact.
- **Live stale lane (environment, unchanged from round 1)**: `jaiship dispatch GH-495 --resume-prompt …`
  (PID 32301, ~8h) still holds the shared `cli` state fence; gated appends contend
  `state.lock.busy`/`commit.atomic-abort`. Reported for the PM; not a defect of this change.

## Next step

`PROCEED` — the round passes and closes RFIND-14/15/17. PM:
`jaiship workflow next GH-495` (the review guard reads "diff complete; no material finding stands
and no further round is allowed") to record the review completion and advance to `quality_gates`.
