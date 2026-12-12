# Independent local review — GH-495, round 1

- Mode: local (ADOS pipeline), reader `reviewer`
- Work item: GH-495 — Dispatch/resume lifecycle
- Branch: `fix/GH-495/dispatch-resume-lifecycle` @ `971043bea` (delivery complete)
- Base: `main-tools` @ `9b90f3484992705b9836ece7837879bca6233449`
- Contract revision: 35; plan artifact `yaml:chg-GH-495-contract.yaml` (`plan validate` = valid, `readyForDevelopment=true`)
- Shape: `phased`, flags `contract, thin-coverage, first-of-a-kind, irreversible`
- Reviewed at: 2026-12-12

## Round verdict

**FAIL** — `jaiship review verdict GH-495 --reader reviewer --round 1 --verdict fail`
(round_earned=yes; closed the previously-resolved RFIND-11, 12, 13)

- Findings this round: 1 material (RFIND-14), 2 useful (RFIND-15, RFIND-17); 1 duplicate withdrawn (RFIND-16).
- Definition of done: **not met** — open `RFIND-14, RFIND-15, RFIND-17`.

## Findings

### RFIND-14 — code / **material** — server-only stop parks instead of refusing (AC-04)
`packages/adapters/src/harness/opencode.ts:909` (with `packages/cli/src/production.ts:6549`).

AC-04, DEC-04 and both reconciled spec pages (`feature-harness-adapters.md`,
`feature-peak-pausing.md`) require that a park-edge stop **whose only remaining exact-identity
match is server-shaped refuses rather than widening** — i.e. returns `{ confirmed: false }`
and parks nothing. The delivered seam parks it instead:

- `exactIdentityTargets` filters every server-shaped match out of `targets`;
- `reaped: targets.length > 0` therefore reports `false` for a server-only match, contradicting
  `HarnessTerminateResult.reaped`'s documented meaning ("an exact-identity target was MATCHED");
- `production.ts` maps `!terminated && !reaped` to `{ absent: true }`, and the peak seam parks it
  with `session-state-not-preserved`.

Reproduced empirically (throwaway probe, not committed): the argv
`[opencode, --title, ticket-GH-239, service, start]` yields
`{terminated:false, escalated:false, reaped:false}` and no signal — so the composed stop parks
`session-state-not-preserved` (routing to interrupted-lane recovery) rather than refusing.
The `dispatch-peak-isolation` "server-shaped process is never an exact-identity target" case
asserts only the adapter's `terminated` flag, not `reaped` and not the composed classification,
so the refuse clause is unproven. Fix: compute `reaped` from the raw exact-identity matches
before the server filter (server-only → `reaped:true`, `terminated:false` → refuse), and add a
composed-stop assertion for the server-only shape.

### RFIND-15 — code / useful — the worktree-record append failure is dropped silently
`packages/core/src/app/dispatch.ts:1230`.

The engine calls `appendDispatchLaneWorktree(...)` and discards the result. A refused append
(for example a busy fence — the ticket's own `state.lock.busy`) leaves no durable
`dispatch.lane-worktree` fact while the run proceeds to spawn. Unlike the delivered
`lane:append-failed` / `seat-binding:append-failed` bounded evidence (dispatch.ts:1482-1483, with
the explicit "never silently drops its one fact" comment), this new append emits nothing. In a
busy-fence interleaving where both the worktree append and the acquisition lane append
(dispatch.ts:1765) are refused, a dead CLI over a now-dirty worktree can neither reuse (no
record) nor adopt (dirty) and refuses `worktree-add-refused` — re-opening the ticket's poison
window. Recommend surfacing `lane-worktree:append-failed` evidence, or aborting before the spawn.

### RFIND-17 — code / useful — the merge release result is ignored
`packages/cli/src/commands/merge.ts:176`.

The merge command calls `runtime.releasePeakParks?.(ref)` after a `merged` outcome and ignores
the boolean. A failed release leaves the landed ref's standing `peak-window` park with no
disclosure or bounded evidence, so AC-06's "a later `dispatch resume <ref>` is not refused
`dispatch.resume-parked`" can silently fail after a successful landing. No test covers a failed
release. Recommend surfacing the failure as evidence rather than dropping it.

### RFIND-16 — withdrawn (duplicate of RFIND-15)
A contended retry double-submitted the RFIND-15 finding under fence contention; RFIND-16 was
withdrawn.

## What holds (verified)

- **All named suites green** (run on HEAD, `TMPDIR=$PWD/tmp/tmpdir`):
  dispatch-worktree-lifecycle + dispatch-production-worktree + dispatch-resume-recovery (40 pass),
  dispatch-peak-isolation + dispatch-peak-watch + dispatch-peak-production (15 pass),
  merge-production-composition + dispatch-contract-invariance + worktree-seam-house-style (57 pass),
  port-contract-inventory + content-inventory + event-state-additivity + cross-repository-contract (54 pass),
  doc-conformance + harness-opencode-resume-stream (91 pass),
  dispatch-stop-* + merge-landing (42 pass). `pnpm typecheck` clean.
- **Range commit gate**: `scripts/lint-commit-range.sh --base main-tools` → **PASS** (91 commits, 0 offending).
- **Invariants**: lease claim (dispatch.ts:1120) precedes provisioning (1205) precedes the record
  append (1230) precedes the first spawn; a provisioning refusal returns and retries nothing; no
  force path in the create/adopt path; one typed append per state change (worktree record once per
  provisioning; park release once per occupying park).
- **Four deliverables implemented and covered by real cases (red-before-green)**:
  AC-01/AC-02/AC-03 (record-before-spawn, adoption with ownership tracking and failed-step-after-
  adoption, dead-CLI reuse with WIP byte-identical and HEAD unchanged); AC-05 (absent-session park
  at the golden and production seams, accepted-by-none still refuses); AC-06 (merged releases only
  the landed ref's peak-window park, owner-hold byte-unchanged, dry-run/refused/no-park write
  nothing, second call no-op). AC-04 isolation (server survives, no sibling signalled, clean group
  group-signalled) holds — except the server-only *refuse* clause (RFIND-14).
- **Record family guard**: absolute path, non-empty ref/repository/attempt, known owner facts,
  known harness kind, single-line base ref, non-empty profile, instant — sound. Append-only
  (`immutable:false`) over an append log permits a second provisioning record without
  `state.write.failed`; the record is carried by the acquisition lane record's own `worktreePath`,
  so a failed worktree append is not the sole durable path (narrows RFIND-15's reach).
- **Export/census**: `v1-contract-inventory.json`, `state-additivity-baseline.json`,
  `content-inventory.test.ts` allowances and the lockstep 5-package minor changeset are consistent
  and green.
- **No authority/permission/merge-policy/decision-policy change; no agent/command/plugin change;
  no hand-edited event** (NG-01, NG-04, NG-05). `events.jsonl` grows only by typed appends.
- **Plan audit**: every declared step has a `step.done` event (13/13); each phase has a pm-notes
  evidence entry naming the plan phase id, phase commit and test result. No OPEN_PHASES,
  EVIDENCE_MISSING, or SCOPE_DEVIATION.

## Known deviations — judged

- **PH-02 seam placement** (group-contents decision in `opencode.ts`, primitives in `production.ts`):
  the boundary is sound (the adapter owns terminate decisions; the composition supplies `pgid`,
  `signalPid`, `signalGroup`, the process table and no ambient process access). The AC-04 observable
  is met *except* the server-only refuse clause — RFIND-14 — which is a behavioural defect in that
  seam, not a problem with the seam split.
- **`tests/fixtures/queue/production/harness.ts` clock/`runCadenceWait` injection**: test-only, and
  `production.ts:5649` already consumes `facts.runCadenceWait`; TC-PEAK-019 is deterministic and
  red on base. Acceptable.
- **Commit history / `210600fde` docs sweep**: the range gate passes; the phase subjects use the
  primitive's lowercase template form (red-before the `subject-case` contradiction). The
  `docs(GH-495): contract revise` commit that swept six PH-04 code files is a commit-attribution
  hygiene cost, documented in the pm-notes retro; it passes the gate and does not affect the
  delivered artifact. See environment defect below.
- **`appendDispatchLaneWorktree` result ignored**: judged in RFIND-15 (bounded evidence missing).
- **`releasePeakParks` boolean ignored**: judged in RFIND-17 (bounded evidence missing).

## Environment defect to report (not a source defect)

`jaiship commit GH-495 --from-phase <PH>` refuses `commit.commitlint-failed` because the derived
phase subject is sentence-case (first word capitalised, per the phase-title rule) while
`@commitlint/config-conventional`'s `subject-case` forbids it. This blocked PH-01..PH-04 from
landing through the phase-commit form and forced the lowercase template form. It is a tool
contradiction (recurred from GH-473) to file as a separate open-source work item, not a defect of
this change.

Note also: a live, stale `jaiship dispatch GH-495 --resume-prompt ...` process (PID 32301, started
2026-12-12 03:06) still holds the shared `cli` state fence, and every gated append this review made
contended `state.lock.busy` / `commit.atomic-abort` until a window opened. That is itself an
instance of the "one lane holds the fence / stale lane" surface this ticket targets; recorded here
for the PM, not raised as a finding against this change.

## Next step

`RETURN_TO_DELIVERY` — one material finding (RFIND-14) returns the change to delivery. PM:
`jaiship workflow reopen GH-495 delivery --reason RFIND-14`; the coder addresses RFIND-14 (and,
opportunistically, RFIND-15 / RFIND-17 bounded evidence) on a declared plan step, then the next
review is round 2.
