# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-529
Date: 2026-12-15
Pause Required: no

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Reproduction (read-only)

Established:
- `gh issue view 529 --repo juliusz-cwiakalski/agentic-delivery-os --json number,title,body,state,labels,comments` — exit 0. Ticket body requires (1) central provider peak-hour defaults, (2) per-profile `enabled` toggle + `override`, (3) admission + in-flight enforcement from the effective resolved windows, (4) legacy `peakWindows` compatibility and status/config inspection of inherited/overridden/disabled, (5) `pnpm check`.
- `jaiship context bundle --for pre-code-reader --ref GH-529` — exit 0. revision=1, bundle=sha256:40c856384b52929b107cd9a71a775306196d1079c97967442144ca8b0b0671bc, shape=phased, flags=contract,thin-coverage,irreversible, missing none, warning words-per-criterion (criteria served whole).
- `jaiship context get GH-529 --section <ticket|goal|facts|criteria|decisions|proofs|work|flags> --role pre-code-reader` — all exit 0.
- `jaiship plan validate GH-529` — exit 0, artifact=`yaml:chg-GH-529-contract.yaml`, tier=full, readyForDevelopment=true.
- `jaiship lint change GH-529` — exit 0; gate outcome appended to events.jsonl.
- `jaiship preflight GH-529` — exit 0, verdict=pass checks=7 misses=0 (citations/versions/commands/literals/gates/obligations pass; typed-block skipped).
- `jaiship workflow status GH-529` — exit 0; state reports `delivery`; pm-notes retro records that `pre_code_read` was completed early by a batched `workflow next` before this reader round and says to reopen `pre_code_read` on a material finding. No delivery work started.
- `.jaiship/config.yaml` read: `provider.entries.deepseek.peak` is only 06:00–10:00Z (buffer 0, weekdays) while `delivery.peakWindows` and `paid.peakWindows` repeat 01:00–04:00Z + 06:00–10:00Z (grace 300; delivery second multiplier 3, paid multiplier 2), reproducing the drift and VFACT-06; flags align with the surface map (contract: `contracts/**`; thin-coverage: `packages/**/src/**`; irreversible: `.changeset/**`; `.jaiship/config.yaml` protected and untouched per DEC-05/OQ-01).
- Current-source checks: `packages/core/src/provider/peak-rules.ts` (`deriveGraceSecondsMax` lines 74–83 counts both buffers; `parseProfilePeakWindows` requires positive grace <= derived max; duplicate span+days refusal), `packages/core/src/contracts/provider.ts:22` (`PROVIDER_ZONE_NAME_PATTERN`), `packages/core/src/contracts/status.ts`, `packages/core/src/domain/status.ts`, `packages/cli/src/edge.ts`, `packages/cli/src/production.ts`, `tests/structure/content-inventory.test.ts`, `tests/structure/provider-peak-days-contract.test.ts:230-231`, `tests/checks/doc-conformance.test.ts:3028-3035`, and the spec/guide pages named below.

Could not reproduce:
- Live `jaiship status` output and the pre-code `pnpm check`/test battery: no live runtime vector is cited in the contract and the command policy allowlist admits only `bun test`, `bun run scripts/checks`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries` and `git diff`; the new behavior does not exist on the base. Runtime behavior is therefore judged from current source/spec/conformance reads, and the findings below depend only on facts read or commands run, not on assumptions.

## Findings

1. [material|critical] cross_artifact_consistency / contract — chg-GH-529-contract.yaml AC-01/API-03/DEC-03/PROOF-01 (RFIND-01)
   Gap: Converting a legacy entry peak uses `bufferBeforeSeconds=peak.bufferSeconds`, `bufferAfterSeconds=0`; `deriveGraceSecondsMax` sums both buffers, so a converted window yields `graceSecondsMax=0`. In inherited mode a profile with a central provider (DeepSeek grace 300) plus a legacy-only provider (e.g. this repo's `delivery` providers `zai-coding-plan` + `deepseek` if explicit `peakWindows` were absent) then has `graceSecondsDefault=300 > graceSecondsMax=0` and is refused `provider.profile.invalid` instead of inheriting. AC-01 has no mixed-provider vector. Evidence: `packages/core/src/provider/peak-rules.ts:74-83`, `185-198`; `.jaiship/config.yaml:132,158-162`.
   Suggested remediation target: contract
   Suggested fix: define the grace bound over central windows (or exclude a converted zero after-buffer from the grace maximum), state the mixed-provider result, and add an AC-01/PROOF-01 mixed vector.

2. [material|major] ac_quality / contract — chg-GH-529-contract.yaml AC-04/PROOF-04/TC-04 (RFIND-02)
   Gap: The AC-04 "malformed timezone" vector `Mars/Olympus` is grammar-valid: `PROVIDER_ZONE_NAME_PATTERN = "^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)*$"` matches it, and the delivered parser accepts grammar-valid names as facts (VFACT-02). It therefore yields `provider.peak.zone-unknown` at the composition edge, not `provider.profile.invalid` at `profiles.<name>.peakPolicy.override.windows[0].timezone`; the AC vector contradicts AC-04's own zone-unknown sentence and PROOF-04's predicate. Evidence: `packages/core/src/contracts/provider.ts:22`, `packages/core/src/provider/peak-rules.ts:94-104`, `tests/behaviour/provider-peak-zone.test.ts:83-84`.
   Suggested remediation target: contract
   Suggested fix: use a syntax-invalid literal (e.g. `Europe/` or `../Europe/Berlin`) for the provider.profile.invalid vector and keep `Mars/Olympus` (or another valid unknown zone) solely for the provider.peak.zone-unknown vector.

3. [material|major] plan_coverage / plan_doc_update_coverage — PH-03 (RFIND-03)
   Gap: `tests/checks/doc-conformance.test.ts` is not in any phase path. Its GH374 truth table (lines 3028-3035) requires the exact current sentence in `feature-provider-profiles.md` that profile `peakWindows` "do not participate in profile eligibility or admission", requires `provider-conditions-and-parks.md` to contain "closes admission on Monday through Friday from 06:00 to 10:00 UTC", and asserts `GH374_RETIRED_CLAIMS` includes `profile peakWindows drive the admission gating`. AC-06/PH-03 require changing those sentences, so `ts-test`/`pnpm check` will fail unless the pin is updated in PH-03. Evidence: `tests/checks/doc-conformance.test.ts:2968-3059,3143-3157`.
   Suggested remediation target: plan (PH-03 paths)
   Suggested fix: add `tests/checks/doc-conformance.test.ts` and the GH374 truth-table updates to PH-03 (and AC-06/PROOF-06 scope).

4. [material|major] plan_code_area_coverage — PH-01 (RFIND-04)
   Gap: Adding `provider.peakDefaults` with a `windows` shape carrying optional `days` adds a third `days` schema to `generateConfigSchema`. `tests/structure/provider-peak-days-contract.test.ts:230-231` asserts `collectDaysSchemas(generatedSchema())` has length exactly 2; the plan's PH-01 paths do not include this test, so its `ts-test` gate fails. Evidence: `tests/structure/provider-peak-days-contract.test.ts:206-232`, `packages/core/src/config/schema.ts:5-18`, contract PH-01-S01.
   Suggested remediation target: plan (PH-01 paths)
   Suggested fix: add the pin update of `tests/structure/provider-peak-days-contract.test.ts` to PH-01 (and DEC-08's pin list).

5. [material|major] system_spec_consistency / plan_doc_update_coverage — goal.docs/AC-06/PH-03/NG-05 (RFIND-05)
   Gap: The six declared pages omit current-truth pages that state the superseded behavior: `doc/guides/engine-first-operations.md:198-201` says "Only a profile that declares windows ... is pausable. The shipped provider.profiles branch is empty, so a host that declares no peakWindows gets no lane pausing", and line 580 says "Profile peakWindows do not gate admission"; `doc/spec/features/feature-resident-daemon.md:406` says the watch reads "profile's declared peakWindows rules". After central inheritance these are false (a profile with no raw arrays inherits DeepSeek windows and gates admission), yet NG-05 forbids documentation changes outside the six pages. Evidence: those lines and AC-06's "no page still claims ..." wording.
   Suggested remediation target: contract
   Suggested fix: add both pages to `goal.docs`, AC-06/PH-03, and adjust NG-05/AC-06 scope accordingly (or explicitly state why they remain untouched, which the behavior change contradicts).

6. [useful|minor] plan_code_area_coverage — PH-02 (RFIND-06)
   Gap: PH-02-S01 says to export any required helper and evaluate selection with injected zone facts, but PH-02's path list omits `tests/structure/content-inventory.test.ts` whose per-file `EXECUTABLE_ALLOWANCES` reject undeclared executable exports (`content-inventory.test.ts:30,5167-5240`), and omits `tests/fixtures/provider/profile/selection/fixtures.ts:25` plus the ~10 test suites that construct `ProviderProfile` literals or call `selectProfile`/`nominateProviderProfile` (107 call sites) if the new effective-policy field or zone-facts input is required. Evidence: `content-inventory.test.ts:30,5167-5240`, `tests/fixtures/provider/profile/selection/fixtures.ts:25-33`, `packages/core/src/provider/profile.ts:31-37`.
   Suggested remediation target: plan (PH-02 paths)
   Suggested fix: specify whether the attached effective policy/zone facts are optional with a fallback for programmatically constructed profiles, and add the allowance/fixture paths to PH-02 (or pre-add allowance entries in PH-01).

7. [useful|minor] cross_artifact_consistency / contract — AC-05/PH-02-S02/PROOF-05 (RFIND-07)
   Gap: The status malformed-profile branch is required to fail as `config-invalid`, but no `failureCode` is specified. `feature-status-digest.md:331` says a configuration resolution failure carries the relevant existing `config.*` code and never an error-table code such as `provider.chain.invalid`; `parseAndValidateProfileConfiguration` returns `provider.profile.invalid`. A coder could wire the provider code into `StatusProviderConfigRead.failureCode` and contradict the status spec. Non-material reason: material if a status fixture or status-spec invariant pins failureCode or rejects `provider.*` as a status failureCode.
   Suggested remediation target: contract
   Suggested fix: name the mapping (`reason: "config-invalid"`, `failureCode: "config.value.invalid"`) in AC-05/PROOF-05/PH-02-S02.

8. [cosmetic|nit] format — chg-GH-529-contract.yaml PROOF-01 (RFIND-08)
   Gap: PROOF-01 predicate says "legacy-only entry converts with bufferBefore=bufferAfter complement", which is not the AC-01/DEC-03 conversion (`bufferBeforeSeconds=peak.bufferSeconds`, `bufferAfterSeconds=0`).
   Suggested remediation target: contract
   Suggested fix: reword the predicate to match AC-01/DEC-03.

## Decision Routing
No `needs_human_input`: OQ-01/OQ-02/OQ-03 carry declared defaults, and `.jaiship/config.yaml` remains untouched per DEC-05/OQ-01 (protected-path and owner gate not active; active flags contract, thin-coverage, irreversible match the surface map). Pause Required: no.

## Gate Result
NOT_READY — five material findings (RFIND-01..RFIND-05). Contract remediation targets are RFIND-01, RFIND-02 and RFIND-05 (plus useful RFIND-07); plan/path remediation targets are RFIND-03, RFIND-04 and RFIND-05 (plus useful RFIND-06). PM should reopen the contract/pre-code-read gate as required, starting with the blocking finding(s), before any delivery work.

## Commands Run (evidence)
- `export GITHUB_TOKEN="$(gh auth token)"; jaiship context bundle --for pre-code-reader --ref GH-529` → exit 0 (sha256:40c856384b52929b107cd9a71a775306196d1079c97967442144ca8b0b0671bc)
- `jaiship context get GH-529 --section <id> --role pre-code-reader --reason "DoR round 1"` (ticket, goal, facts, criteria, decisions, proofs, work, flags) → all exit 0
- `gh issue view 529 --repo juliusz-cwiakalski/agentic-delivery-os --json number,title,body,state,labels,comments` → exit 0
- `jaiship plan validate GH-529` → exit 0 (`verdict=valid`, `readyForDevelopment=true`)
- `jaiship lint change GH-529` → exit 0 (gate outcome appended; `events.jsonl` modified by tool)
- `jaiship preflight GH-529` → exit 0 (`verdict=pass checks=7 misses=0`)
- `jaiship workflow status GH-529` → exit 0 (`state: delivery`; pm-notes retro records premature `pre_code_read` completion)
- `jaiship review finding list GH-529 --json` → exit 0 (initially findings 0)
- `jaiship review finding add-batch GH-529 --round 1 --reader pre-code-reader --from-file .ai/local/readiness/GH-529-findings-round1.yaml` → exit 0, 8 operations, commit `de6f63c2b91afda8a61e5037f143eece14004189`
- `jaiship review finding list GH-529 --json` → exit 0, RFIND-01..RFIND-08 present
