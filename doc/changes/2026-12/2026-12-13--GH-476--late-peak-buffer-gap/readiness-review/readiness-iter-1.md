# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-476
Date: 2026-12-13
Pause Required: no

Contract revision 5, bundle `sha256:e85d76337c332f792ade3a13f9885c87bdeff2e35d9799d44ddf5275bb812e55`.
The protected-path owner gate (open-items question ref 1) is open and expected; it is a
separate merge gate, not a reader pause.

## Facet Summary
- spec_completeness: PASS (RFIND-02 useful)
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS (RFIND-03 useful)
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL (RFIND-01 material)
- dod_defined: PASS

## Findings

1. [material|major] plan_code_area_coverage — contract `work.phases[1].steps[1]` (PH-02-S02) and `work.phases[0].steps[1..2]` (PH-01-S02/S03).
   Gap: The raw contract lists the four spec pages as bare step paths (lines 143-149), which the
   plan projection serves as `access: write, edit: modify`; the PH-02 phase paths declare those
   same pages `access: read` (lines 133-136) and the PH-02-S02 action says "no spec page is
   edited". The step's promised "record" also has no declared path. PH-01-S02/S03 step paths are
   bare strings defaulting to `modify` while the phase declares `add` (lines 104-105). The lint
   does not catch this because `declaredPathsOf` dedupes by path and the phase read entry wins
   (`packages/core/src/domain/lint-change.ts` lines 459-485); a step executor still reads write.
   Evidence: `jaiship context bundle` work section; raw contract lines 104-149; `jaiship plan
   validate GH-476` valid; `jaiship lint change GH-476` pass with a paths warning.
   Suggested remediation target: contract (`work` PH-02-S02, PH-01-S02/S03).
   Suggested fix: set the four spec-page step paths to `access: read` (or remove them), declare
   where the no-edit record lands (pm-notes/doc-syncer), and set the PH-01 step `edit` to `add`.
   Persisted as RFIND-01 (material, category `contract`, route contract-author).

2. [useful|minor] spec_completeness / contract — ticket acceptance bullet 2 vs AC-05/VFACT-05/DEC-02.
   Gap: The ticket asks that "the overlay comment and the effective config agree; an override that
   claims to set the buffers actually does (or the comment is removed)". No criterion or proof
   names the overlay comment; AC-05 only states that no operator overlay is required, and DEC-02
   reads the committed file without citing the ticket's evidence that the overlay declares no
   `peakWindows` override. VFACT-05 proves only that the overlay is absent in this worktree.
   The substance follows from AC-01 (committed 300s), so this is a traceability gap, not a
   behaviour gap. Evidence: `gh issue view 476` acceptance bullet 2; contract AC-05, VFACT-05,
   DEC-02; `.gitignore` line 23; no `.jaiship/config.local.yaml` in the worktree.
   Suggested remediation target: contract.
   Suggested fix: state in AC-05/VFACT-05 that the committed 300s makes the overlay comment's
   margin claim true, and cite the ticket's overlay evidence (or record the operator action).
   Persisted as RFIND-02 (useful, category `contract`, non-material reason recorded).

3. [useful|minor] test_traceability / coverage — AC-04 and PROOF-04.
   Gap: AC-04 quantifies over every weekday instant 04:05Z-05:54Z inclusive, while PROOF-04 scans
   each minute and its `notProven` admits seconds are not scanned. The sampling is sufficient in
   fact because the only boundaries are 04:05 and 05:55 and are minute-aligned, but the contract
   does not state that argument. Evidence: contract AC-04, PROOF-04 predicate and `notProven`,
   TC-04.
   Suggested remediation target: contract or test plan.
   Suggested fix: add the constancy argument to PROOF-04, or scan the boundary seconds.
   Persisted as RFIND-03 (useful, category `coverage`).

4. [useful|minor] process — contract `notes.scope-boundary` (line 166).
   Gap: The ticket's Evidence paragraph includes GH-437 (started 04:09:49Z, died by 04:15Z, no
   park, no commit beyond 71bce4352). That lane death is outside the late-buffer fix and is not
   named in the contract's scope boundary or NG-01..04; the fix proves the policy, not that the
   gap produces delivery. Evidence: `gh issue view 476` Evidence; contract line 166 and
   NG-01..04.
   Suggested remediation target: contract / PM open items.
   Suggested fix: record it once as a separate defect and name GH-437 or a new ticket.
   Persisted as RFIND-04 (useful, category `process`).

5. [useful|minor] fact — contract `flags.removed` vs `notes.flags-and-owner-gate`.
   Gap: The note at line 168 says "contract and thin-coverage are recorded as removed", but
   `flags.removed` is `[]` (line 158). The removals are not in the store the gate reads. Evidence:
   raw contract lines 158 and 168; `jaiship contract classify GH-476` proposes first-of-a-kind
   only and writes nothing.
   Suggested remediation target: contract.
   Suggested fix: record the removals with VFACT reasons via `contract classify --remove`, or
   correct the note.
   Persisted as RFIND-05 (useful, category `fact`).

## Reproduction

Run (read-only):
- `jaiship context bundle --for pre-code-reader --ref GH-476` and `context get` for ticket, goal,
  facts, criteria, decisions, proofs, work, flags (revision 5, bundle hash above).
- `GITHUB_TOKEN="$(gh auth token)" gh issue view 476` (title, body, milestone M6, label `change`).
- Python `yaml.safe_load` of `.jaiship/config.yaml`, evaluating
  `max(0, start - bufferBefore)` and `min(86400, end + bufferAfter)`.
- Source reads: `packages/core/src/provider/peak.ts` (`peakWindowOpenSeconds`,
  `peakWindowEndSeconds`), `peak-rules.ts` (`deriveGraceSecondsMax`, `parseProfilePeakWindows`),
  `packages/core/src/domain/daemon-peak-pause.ts` (`decidePeakStops`, `isoOf`),
  `packages/core/src/domain/lint-change.ts` (`declaredPathsOf`, `pathStep`),
  `scripts/checks/changeset/classification.ts`, `scripts/checks/ci-topology.ts`.
- `bun test tests/behaviour/daemon-peak-window-park.test.ts` -> 14 pass, 0 fail, 236 expect calls.
- `jaiship plan validate GH-476` -> valid, artifact `yaml:chg-GH-476-contract.yaml`, tier full.
- `jaiship lint change GH-476` -> pass; warnings `change.paths.not-started` and measures (criteria
  average 43 words vs guide 40).
- `jaiship preflight GH-476` -> pass, checks 7, misses 0; proposes the four spec pages.
- `.gitignore` line 23, surface map (`protected: .jaiship/config.yaml`; `irreversible:
  .changeset/**`), `.changeset/config.json` fixed group of five, no `gh-476` changeset present.

Established:
- Base committed delivery and paid profiles: late 06:00-10:00Z window, `bufferBeforeSeconds`
  7200, `bufferAfterSeconds` 600 -> effective open 04:00:00Z, effective end 10:10:00Z. Early
  01:00-04:00Z window, 1800/300 -> open 00:30:00Z, effective end 04:05:00Z. `graceSeconds` 300;
  derived maximum 300 (min of 1800, 300, 7200, 600). Entry buffers 7200 (subscription) and 0
  (pay-as-you-go). Intended 300 -> open 05:55:00Z; a 05:55Z observation has grace deadline
  06:00:00Z and window end 10:10:00Z; the usable gap is [04:05Z, 05:55Z).
- The ticket's reported defect is real at the base; the expected-on-base arms (PROOF-01 and
  PROOF-04 red, PROOF-02 and PROOF-03 green) are consistent with the base values and the source
  arithmetic.
- `.jaiship/config.local.yaml` is absent and git-ignored, so the committed policy is the policy in
  this worktree.
- No `doc/spec/**` page states the committed profile window values; `feature-provider-engine.md`
  line 92 and `feature-config-layer.md` line 127 state the unchanged shipped/entry-level 7200.
- The change is release-affecting (`.jaiship/config.yaml` and `tests/**` are not documentation
  classes), so one minor changeset naming the five fixed-group packages is owed; none exists yet.
- Preflight, lint and plan validation pass; the existing daemon peak-window suite passes.

Not established:
- The new regression suite (file does not exist yet) and its actual red/green runs.
- The owner host's `.jaiship/config.local.yaml` content (absent here); only the ticket's evidence
  that it declares no `peakWindows` override.
- A live daemon observation and the cause of GH-437's lane death.
- The changeset content (not written) and CI `ts-aggregate` on the change branch.

## Open Items
- Protected-path owner gate question ref 1 is open; expected, not a finding. Merge stays gated
  until the owner signs.
- RFIND-01 (material) blocks: the PM reopens `contract` with RFIND-01, the contract author fixes
  the PH-02-S02/PH-01 step path metadata and record home, and the change re-enters
  `pre_code_read`.
- The other four findings are useful and do not fail a facet; they may be addressed in the same
  revision.

## Targeted Re-Review Scope
`work.phases[0].steps[*].paths` (PH-01-S02/S03), `work.phases[1].steps[1]` (PH-02-S02 paths and
action/record home), `criteria` AC-05 and `facts` VFACT-05 if the overlay wording changes,
`flags.removed` and `notes.flags-and-owner-gate`, and AC-04/PROOF-04 if the sampling wording
changes. No other section moved at revision 5; a re-review reads only these.
