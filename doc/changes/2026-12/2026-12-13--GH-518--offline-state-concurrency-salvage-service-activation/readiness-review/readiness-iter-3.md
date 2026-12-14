# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-518
Date: 2026-12-13
Pause Required: no
Contract: revision 17 (`b8b14aa4a`; delta `115d3db78..b8b14aa4a`)
Plan source: yaml:chg-GH-518-contract.yaml (tier full, `plan validate` valid, readyForDevelopment=true)
Round: 3 (ceiling raised once by the PM for RFIND-09, single-use; no `rounds allowed` re-check taken)

## Reproduction (reproduced before judging)

| Command at `b8b14aa4a` | Observed |
|---|---|
| `jaiship context bundle GH-518 --for pre-code-reader` | revision 17, missing: none |
| `jaiship plan validate GH-518` | `valid`, `tier=full`, `readyForDevelopment=true` |
| `jaiship lint change GH-518` (pre-delivery) | `verdict=pass`, `reachedStep=measures`, paths step `pass` with only `change.paths.not-started` |
| `jaiship preflight GH-518` | `verdict=pass checks=7 misses=0` |
| probe: delivery-shaped diff (below) | `verdict=pass`, paths step `pass`, **0 findings, 0 warnings** |
| `jaiship review finding list GH-518` | RFIND-01..08 closed/settled; RFIND-09/10 open |

### RFIND-09 probe (the reviewer's own probe form)

The author's claim was checked independently, not taken on report:

1. Declared paths parsed from revision 17: **47 entries, 35 unique (41 write entries over 29 unique
   files, 6 read entries)** — the 41 write entries are exactly the 41 the contract-author reports.
2. Detached worktree at `b7f8bd46b`; every declared write path mutated (the `.changeset/` entry
   created, `edit: add`), plus the three delivery artifacts under the change folder
   (`chg-GH-518-pm-notes.yaml`, `readiness-review/readiness-iter-3.md`,
   `candidates/probe.yaml`); committed (`32` changed paths = 29 write files + 3 artifacts).
3. `jaiship lint change GH-518` in that worktree:
   `verdict=pass`, `reachedStep=measures`, `paths` → `status=pass`, `findings=[]`, `warnings=[]`.
   No `change.paths.unmodified`, no `change.paths.out-of-scope`, no `change.paths.undeclared`.

Why the chosen form holds, read from the rule itself:
- `access: read` keeps the entry out of `writeEntries`, so the unmodified rule
  (`lint-change.ts:879-891`) never tests it; the pre-delivery `not-started` disclosure is the only
  state it can produce.
- The trailing slash makes `coversPath` (`lint-change.ts:488-495`) match the folder's contents by
  prefix, so the entry names the pm-notes and the readiness-review reports rather than an inert
  directory name.
- Independently of the entry, a diff path under the resolved change folder is skipped by the
  scope loop (`lint-change.ts:903-906`), so the change's own capsule can never be out of scope and
  the entry cannot mask an out-of-scope write.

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

## Dispositions (round 2 → revision 17)

| Finding | Disposition | Evidence |
|---|---|---|
| RFIND-09 | FIXED | PH-05 declares `doc/changes/2026-12/2026-12-13--GH-518--offline-state-concurrency-salvage-service-activation/` with a trailing slash and `access: read`; `lint change` passes pre-delivery and passes the delivery-shaped-diff probe with the paths step clean (0 findings, 0 warnings); no `change.paths.unmodified` is reachable from the entry |
| RFIND-10 | FIXED | `packages/core/src/state/index.ts` is declared by PH-01, PH-02, PH-03 and PH-04 (path parse: `state/index in phases: [PH-01, PH-02, PH-03, PH-04]`), so the PH-02 base-aware salvage classification and the PH-04 `verifiedAllState` delegation each disclose the file |

RFIND-01..08 stay verified fixed from round 2 and were not re-litigated.

## Revision 17 scope check (`115d3db78..b8b14aa4a`)

The delta is the revision bump plus three lines: `packages/core/src/state/index.ts` added to PH-02
and PH-04, and the PH-05 folder entry rewritten from `{edit: add}` (bare folder) to
`{access: read, trailing slash}`. Nothing else in the contract changed.

- Every path a phase's steps edit is declared by that phase (PH-01 `production.ts` for
  `verifyShards`, PH-02 `commands/state.ts`/`production.ts`/`help.ts`/`state/index.ts`, PH-03
  `entrypoint.ts`/`index.ts`, PH-04 `service-main.ts`/`service/engine.ts`/`shard/verify.ts`, PH-05
  the two spec pages, the command reference, the changeset, the two test files). No missing path.
- No scope creep: the two additions are files the phase steps already named in their goals; the
  folder entry names the change's own capsule, which is inside every phase commit already.
- No forbidden/protected conflict: the protected list is `.jaiship/config.yaml` and
  `.opencode/{agents,commands,skills}/**` (`.jaiship/config.yaml:218-223`); `doc/changes/**` and
  `.changeset/**` are neither protected nor secret. Every `read` entry exists (`pathExists` holds:
  `change.ref.unresolved` absent).
- Shape unchanged: 5 phases, `phased`, no new flag.

## Observations (recorded, not findings)

- PH-05's folder entry says `access: read` while PH-05-S05 commits the pm-notes, the review reports
  and the capsule events there. That reading is coherent — the phase does not *author* its capsule,
  the tools do (the same reading GH-473 used for paths written before the phase) — and no gate
  consumes `access` other than lint's `writeEntries` filter, so the entry cannot refuse a real
  delivery write. `write` with the same trailing slash would pass identically; the form is a
  wording choice, not a defect.
- Tool quirk, disclosed: the PM's `review rounds allowed --allow` records its raise as a
  `review.verdict` event whose identity is the round-3 pass key, so this round's own verdict append
  dedupes onto it (the raise payload carries `artifact: ceiling-raised: ...`). The round's closures
  for RFIND-09/10 land in the same commit, so the round is still closed as `pass` with both findings
  `closed`.
- Residual ambiguity carried from round 2, unchanged and unraised: API-1/DEC-01 do not state the
  outcome after the 5-attempt bound if a fence is still live and the observations are identical;
  the coder reports the last classified tear and the reviewer asserts it.

## Findings

None. No facet carries a `material` finding and no pause flag exists.

## Settlement (recorded through the `review` family)

| Command | Result | Commit |
|---|---|---|
| `review finding resolve GH-518 RFIND-09 --by pre-code-reader --note <probe evidence>` | `RFIND-09 resolved` | `a6f6fc5b4` |
| `review finding resolve GH-518 RFIND-10 --by pre-code-reader --note <path evidence>` | `RFIND-10 resolved` | `12135bbc3` |
| `review verdict GH-518 --reader pre-code-reader --round 3 --verdict pass` | `verdict pass`, `closed RFIND-09, RFIND-10` | `d1d21d027` |

`review finding list GH-518`: 10 findings, all `closed`/`settled`; `definition of done  met  open:`.
The verdict commit carries the two closure events; the round-3 `review.verdict` append dedupes onto
the ceiling-raise event described under Observations (same identity, verdict `pass`).

## Next step

State stays `pre_code_read` with the guard `no material finding stands` satisfied; the PM runs
`jaiship workflow next GH-518` to leave the state, then proceeds to `delivery`.
