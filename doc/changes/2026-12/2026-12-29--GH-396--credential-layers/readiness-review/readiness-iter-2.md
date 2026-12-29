# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-396
Date: 2026-12-29
Pause Required: no

Contract revision: 7 (shape phased, flags contract, thin-coverage, first-of-a-kind, security, irreversible), state `pre_code_read`.
Bundle: `sha256:e01f420bf61e6c65b36052c99b0dc35e4dd97c304d077c2f2d0e1ece4b154090` (`jaiship context bundle GH-396 --for pre-code-reader --ref GH-396`: shape phased, flags contract, thin-coverage, first-of-a-kind, security, irreversible, size 43351 B, 144 lines, duplicate_lines 0%, sections ticket/goal/facts/criteria/decisions/proofs/work/flags, missing none). Sections read with `jaiship context get GH-396 --section <id> --role pre-code-reader --reason "round 2 verification"`.
Plan source: `yaml:chg-GH-396-contract.yaml` (`jaiship plan validate GH-396`: verdict valid, tier full, readyForDevelopment true). `jaiship lint change GH-396`: verdict pass (warnings only: paths not started, bounded corpus skips, CI-mirror warning).
Prior findings: round 1 landed 3 material (RFIND-01..03) + 1 useful (RFIND-04, accepted by PM with expiry 2027-03-31).

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts at close of round 2: RFIND-01 and RFIND-02 verified resolved (resolved events landed, closed by the round-2 verdict); RFIND-03 material still open (persistent residual role-surface path); RFIND-05 new material open; RFIND-04 accepted terminal. Facets failing: `plan_coverage` only (RFIND-03 and RFIND-05).

## Round-1 finding resolution status

- **RFIND-01 — verified resolved (closed by verdict).** Contract rev 7 now states and proves every-layer placement: DEC-01 and DEC-06 require credentials/bindings only from `<hostStateRoot>/credentials/config.yaml`, integrations and legacy `provider.credentials`/`github.credential`/`jira.credential` only from the repository-committed manifest, and refusal of committed, user-global, system and repository-local credentials/bindings and misplaced integrations; AC-01 and AC-06 carry the same rule and the legacy committed carve-out; PROOF-01 (TC-01), PROOF-04 (TC-02) and PROOF-07 (TC-06) name repository-committed/user-global/system refusal; work PH-02-S02 builds the pure every-layer validator, PH-03-S02 applies it in `config-source.ts` across every file layer, and PH-03-S04 adds the placement tests.
- **RFIND-02 — verified resolved (closed by verdict).** All 14 step actions render a `step.done` body under `COMMIT_MAX_BODY_CHARS` 1200 (`packages/core/src/contracts/commit.ts:101`, `packages/core/src/domain/commit-message.ts:128-130`). Using the contracted evidence lines and trailers (`packages/core/src/messages/registry.ts:219-239`, `render.ts:341-342,381-383`, `packages/cli/src/commands/step.ts:716-744`), PH-02-S02 is 888 chars and renders 1070; the largest is PH-03-S02 at 1095. Every other step is 365..1041.
- **RFIND-03 — STILL OPEN (persistent; partly addressed).** The revision moved the `.changeset` add, `tests/**` pins and the `@decision-advisor` ADR-0016 dispatch out of PH-04 into new PH-05 (executor default coder), and PH-04 paths now exclude `.changeset` and `tests/**`. However PH-04 is still `executor: doc-syncer` and still declares `doc/documentation-handbook.md` at contract line 256, with PH-04-S01 (line 265), goal scope line 32, API-3 line 37, DEC-07 line 92 and specs-guide-adr line 357 instructing doc-syncer to add the guide link there. `.opencode/agents/doc-syncer.md:69-79` lists its allowed surface as `doc/00-index.md`, `doc/guides/**`, `doc/overview/**`, `doc/spec/**`, `doc/contracts/**`, `doc/domain/**`, `doc/quality/**`, `doc/ops/**`, `doc/diagrams/**`, `doc/decisions/**` ("never touched outside it"), and :118 repeats the safety rule; `doc/documentation-handbook.md` is not in that list. Precedent: `doc/changes/2026-12/2026-12-02--GH-418--harness-current-file-format/readiness-review/readiness-iter-1.md:33` records that `doc/documentation-handbook.md` is outside doc-syncer roots and correctly assigned to delivery. The phase cannot be delegated as written.
- **RFIND-04 — resolved in wording; accepted terminal.** AC-01 now names the legacy carve-out ("beside the unchanged committed `provider.credentials` and legacy `github.credential` and `jira.credential` references"), matching AC-06, DEC-01 and VFACT-10.

## Findings

### Material

1. [material|major] plan_coverage — `chg-GH-396-contract.yaml#work.phases[PH-04]` (`executor: doc-syncer`), `#paths` line 256, `#steps[PH-04-S01]` line 265, `#goal.scope` line 32, `#interfaces[API-3]` line 37, `#decisions[DEC-07]` line 92, `#notes[specs-guide-adr]` line 357 — **RFIND-03 (persistent, still open)**
   Gap: PH-04 (`executor: doc-syncer`) still declares and instructs an edit to `doc/documentation-handbook.md`, which is outside the doc-syncer allowed surface (`/home/juliusz/.jaiship-state/worktrees/agentic-delivery-os-gh-288-2c548742/GH-396/.opencode/agents/doc-syncer.md:69-79` "Allowed surface (never touched outside it)" and :118 safety rule; GH-418 readiness-iter-1 line 33 confirms the handbook is outside doc-syncer roots and belongs to delivery). The .changeset/tests/ADR portions of RFIND-03 are fixed by PH-05, but this path remains and PH-04 would stall or require an unauthorized edit.
   Suggested remediation target: contract (work, goal.scope, interfaces, decisions, notes).
   Suggested fix: move `doc/documentation-handbook.md` (path and guide-link instruction) from PH-04 to PH-05 coder (add the path and step instruction there), and update PH-04 goal/action, goal scope, API-3, DEC-07 and specs-guide-adr to say doc-syncer edits only its allowed roots; keep the six specs, doc/00-index.md and doc/guides/credentials.md in PH-04.

2. [material|major] plan_coverage — `chg-GH-396-contract.yaml#work.phases[PH-03]` (`PH-03-S01` line 233, `PH-03-S02` line 236, `PH-03-S04` lines 242-243, phase verify line 244), `#decisions[DEC-09]` line 96, `#notes[work-test-plan]` line 356 — **RFIND-05 (new)**
   Gap: PH-03 verification is declared red before its prerequisites land. (a) PH-03-S01 writes `tests/behaviour/config-sources.test.ts` assertions for every-layer placement refusal, CI=true skip and updated lane-overlay fixtures, while `config-source.ts` placement refusal is only implemented in PH-03-S02; current `packages/adapters/src/file/config-source.ts` contains no placement refusal (grep confirms; VFACT-06) and `.opencode/agents/coder.md:96,99` requires each step's verify command to pass before `step done`, so S01's `cmd-config-sources` verify is red. (b) PH-03-S04 and the PH-03 phase verify cite `gate: ts-test`, which runs `pnpm test` over the whole battery (`doc/spec/features/feature-monorepo-scaffold-toolchain.md:220`; `package.json:14`; `bunfig.toml` discovers `tests/**`, so it includes the PH-01 acceptance carrier). PH-01-S01 action line 165, TC-01 line 136, AC-12 and PROOF-21 require the acceptance carrier to assert the guide/ADR/spec contract content, which only lands in PH-04 (guide/docs) and PH-05 (ADR-0016, registry and pins); `ts-test` cannot exit 0 at PH-03-S04/PH-03, so delivery stalls there. DEC-09 line 96 and work-test-plan line 356 repeat "ts-test gate from PH-03 onward". Same defect class as GH-667 readiness-iter-1 RFIND-02 (ts-test ran an expected-red acceptance carrier in an earlier phase).
   Suggested remediation target: contract (work, decisions, notes).
   Suggested fix: move the config-sources refusal/CI/lane-overlay test and fixture-expectation updates from PH-03-S01 to PH-03-S02 so S01's verify passes; remove `{gate: "ts-test"}` from PH-03-S04 and PH-03 verify, update DEC-09/work-test-plan to place full `ts-test` at PH-05 after PH-04 docs and ADR/pins land, or split the guide/ADR/spec contract assertions out of TC-01 into a PH-05-run suite; keep the full `ts-test`/`ts-aggregate` gates in PH-05.

### Useful / Cosmetic

None newly recorded in round 2. RFIND-04 accepted (useful, terminal).

## What reproduction established in round 2

- Re-read contract revision 7 via bundle/sections; `jaiship plan validate GH-396` valid/full/readyForDevelopment=true; `jaiship lint change GH-396` pass.
- Re-verified ticket constraints from GH-396 comments: host layer only table at comment line 45; project-local credential refusal with host-layer message at comment line 50; committed manifest allowlist at comment line 12; the ticket requires ADR authoring through `@decision-advisor` and links from the handbook, but no ticket requirement overrides the recorded role allowed surface.
- Re-verified RFIND-01 resolution against AC-01/AC-06/DEC-01/DEC-06/PROOF-01..07/TC-01/02/06 and work PH-02-S02/PH-03-S02/PH-03-S04.
- Re-rendered all 14 step bodies from the contract YAML using the repository's declared action/evidence/trailer rules: PH-01-S01 911, PH-02-S01 409, PH-02-S02 1070, PH-02-S03 1032, PH-02-S04 365, PH-03-S01 917, PH-03-S02 1095, PH-03-S03 906, PH-03-S04 742, PH-04-S01 753, PH-04-S02 840, PH-05-S01 529, PH-05-S02 860, PH-05-S03 609; all <= 1200.
- Re-verified role facts: `.opencode/agents/doc-syncer.md:66-82,118` allowed surface excludes `doc/documentation-handbook.md`; `.opencode/agents/coder.md:71,96,99` coder delegates non-coder phases and runs each step's verify before `step done`; `.opencode/agents/decision-advisor.md:120-123,304-306` writes only the single decision record; `.opencode/agents/doc-syncer.md` tools remain glob/read/write/edit only.
- Reproduced RFIND-05 evidence: `packages/adapters/src/file/config-source.ts` currently has no placement-refusal code; `package.json:14` test runs `scripts/gate/battery-durations.ts run`; `doc/spec/features/feature-monorepo-scaffold-toolchain.md:220` states the `ts-test` job runs `pnpm test`; `bunfig.toml` root discovery covers `tests/**` so tests/acceptance/gh-396-credential-layers.acceptance.test.ts runs under ts-test; contract PH-01-S01/TC-01/AC-12/PROOF-21 require guide/ADR/spec contract assertions in that carrier while PH-04/PH-05 deliver those artifacts; contract DEC-09 line 96 and work-test-plan line 356 claim ts-test from PH-03 onward.
- Verified `jaiship review finding list GH-396` before round 2: RFIND-01..03 raised material, RFIND-04 accepted useful; no prior readiness round 2 record.
- Not reproduced: no source edits or test execution; no ticket behavior command beyond GitHub reads; acceptance carrier does not exist yet (added in PH-01). No git operations run.

## Decision routing

- RFIND-03 (persistent) and RFIND-05: `change`, to be recorded in the contract by `@contract-author`.
- No new system/precedent decision requires a human pause; ADR-0016 remains a Proposed PH-05 deliverable noting the ADR-0015 citation mismatch; OQ-01/02/03 defaults stand. Pause Required: no.

## Next

Round 2 closes with `jaiship review verdict GH-396 --reader pre-code-reader --round 2 --verdict fail`: RFIND-01 and RFIND-02 are resolved and will be closed by the verdict; RFIND-03 remains open and RFIND-05 is open. On NOT_READY the PM reopens `contract` with `jaiship workflow reopen GH-396 contract --reason RFIND-05` (or RFIND-03; both block), `@contract-author` revises the contract, then `jaiship lint change GH-396`, `jaiship preflight GH-396`, and a further round is requested with `jaiship review rounds allowed GH-396 --reader pre-code-reader --round 3` (round ceiling 3) before it starts.
