# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-664
Date: 2026-12-26
Pause Required: no

Contract revision: 4 (bundle sha256:430a3ac499f86c3a2a775ecaef38ed0f361805b74686b6458c380e9a21c6e4f7)
Shape: phased; flags: thin-coverage, irreversible

## Facet Summary
- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Ticket Reproduction

Established by read-only commands and source reads in this checkout (base `9b61e47a75c95264684c5da48486c4ade65761a7`, HEAD `d9e90ceac`):

- `GITHUB_TOKEN=$(gh auth token) gh issue view 664 --json ... -R juliusz-cwiakalski/agentic-delivery-os`: ticket OPEN, labels `change` + `priority:medium`, milestone `M6: Efficient change delivery` (#7), body matches the four acceptance criteria and scope quoted by the contract.
- `package.json` read: `build=pnpm -r build`, `pretypecheck=pnpm build`, `pretest=pnpm build`, `pretest:affected:run=pnpm build`; `scripts.check` splits on `&&` into exactly 21 steps; no `precheck`/`postcheck`.
- `packages/{core,cli,adapters,mcp,opencode,testkit}/package.json` read: each declares `build`; core = `tsc -p tsconfig.json && bun run ../../scripts/checks/exports-parity.ts --generate-config-artifacts`, the other five = `tsc -p tsconfig.json`.
- `packages/cli/src/production.ts` read: `declaredAggregateStepsOf` (~line 4426) splits the `&&` chain; `readAggregateCommand` returns `{file:"bun", args:["run","check"], steps}`; `runAggregate` (~lines 8412-8535) spawns each parsed step through `spawnTracked` with no invocation token/marker.
- Specs read: `doc/spec/features/feature-monorepo-scaffold-toolchain.md` lines 126 and 169-171 and `doc/spec/features/feature-config-layer.md` line 775 state the current pre-hook/build prerequisites as VFACT-05 claims.
- Existing pin suites read: `tests/gate/gate-wiring-invariants.test.ts` (lines 190-191, 242-247, 513-514), `tests/structure/build-artifact-entry.test.ts` (lines 65-71), `build-artifact-entry-support.ts` (lines 53-58), `tests/structure/changeset-additivity.test.ts` (five fixed packages at minor, testkit absent, non-empty body). `bun test tests/structure/changeset-additivity.test.ts`: 12 pass, 0 fail.
- `.jaiship/config.yaml` read: `surfaceMap` thin-coverage `packages/**/src/**`, irreversible `.changeset/**`; `commandPolicy.allow` contains the six listed entries; protected list has neither `package.json` nor `scripts/gate`.
- Ticket's commit fact: `git cat-file -t 759ee5a0a` = commit; `git show 759ee5a0a:package.json` declares `build`/`pretypecheck`/`pretest` as claimed; `git show 759ee5a0a:packages/cli/src/production.ts` has `runAggregate`.
- pnpm lifecycle probe run in `tmp/tmpdir/prepost-probe` and removed: with pnpm 10.18.3, `pnpm check` runs `precheck`, `check`, `postcheck` as separate child hooks and `pnpm typecheck` runs `pretypecheck` separately (used for RFIND-03).
- Pack check: `npm pack --dry-run --json` in `packages/core` lists `package.json` among 1653 packed files (used for RFIND-02).
- Mechanical half: `jaiship plan validate GH-664` valid/full/readyForDevelopment=true; `jaiship lint change GH-664` pass; `jaiship preflight GH-664` pass 8 checks 0 misses; `jaiship review finding list GH-664` was empty before this round.

Could not reproduce: actual cold/warm per-package build counts and wall times for `pnpm check` and the recorder split steps. Running them would rebuild `dist/` and exercise the full aggregate, outside this read-only gate; the counts were established statically from the two root pre-hooks and the recorder's separate child spawns.

## Findings

1. [material|major] cross_artifact_consistency — chg-GH-664-contract.yaml#AC-01, PROOF-01, work PH-01..PH-03, OQ-01, DEC-06
   Gap: Ticket AC-01 requires tracing cold and warm package build counts and end-to-end wall times for both `pnpm check` and the recorder split steps, comparing with the pinned direct-build candidate, and retaining the prototype only with measured net benefit after validation cost. `work` has no step or path that runs/records the real paired timings or the keep-or-revert decision; PH-01..PH-03 only add fixture arithmetic in `tests/gate/battery-durations-run.test.ts`, and PROOF-01's `notProven` itself admits "the delivered measurement records paired timings on the real repository". Delivery can pass every declared proof without performing the ticket's measurement.
   Suggested remediation target: contract/work
   Suggested fix: add a work step (with a declared evidence path, e.g. a measurement record under the change folder) that runs paired cold/warm timings against the direct-build candidate on both entry points, records counts/validation cost/wall times, and records the keep-or-revert outcome (reverting wrappers/pre-hooks if the OQ-01 condition fails); tie a proof obligation to that evidence.

2. [material|major] ac_quality — chg-GH-664-contract.yaml#NG-04, AC-04, PROOF-06, DEC-02
   Gap: NG-04 forbids any change to "pack contents" and AC-04/PROOF-06 require "pack outputs are unchanged", while DEC-02 and PH-01-S02 modify the `build` script in all six `packages/*/package.json` manifests. `npm pack --dry-run --json` in `packages/core` lists `package.json` in the packed files, so every publishable tarball's `package.json` bytes necessarily change. `tests/checks/exports-parity.test.ts` only checks attw/exports parity and does not compare pack-output bytes, so PROOF-06 does not prove the stated predicate.
   Suggested remediation target: contract
   Suggested fix: narrow NG-04/AC-04/PROOF-06 to the true invariant — publishable `dist/` bytes, exports maps and `files` entries unchanged, with the only tarball delta being the six manifest `build` script fields — and align the proof predicate/TC-06 accordingly (or add a pack-diff assertion limited to that delta).

3. [material|major] plan_coverage — chg-GH-664-contract.yaml#DEC-01, API-02, DEC-05, PH-01-S02
   Gap: DEC-01/API-02 authorize reuse only when the marker's owning process identity (pid plus start identity) is alive and an ancestor of the hook. For root `pnpm check`, `precheck` is a sibling pnpm lifecycle child around the `check` shell (probed with pnpm 10.18.3: precheck/check/postcheck are separate child hooks), so a marker owned by the precheck process is dead by the time `pnpm typecheck`/`pnpm test` hooks run and is not an ancestor; no token env is propagated across root siblings. The contract never states that the root marker records the invoking pnpm process identity (or how precheck discovers it), and PH-01-S02 adds `precheck`/`postcheck` scripts with no step defining the helper's open/release implementation or interface. Root `pnpm check` reuse is unrealizable as specified without an unstated mechanism.
   Suggested remediation target: contract/work
   Suggested fix: specify the root marker owner as the invoking `pnpm check` process (and how precheck records it: parent/ancestor process identity plus start identity) or a validated alternative, name the helper open/release subcommands and their contract, and add a root lifecycle test that drives real `pnpm check` precheck/check/postcheck rather than only fixtures.

4. [useful|minor] decision_capture — chg-GH-664-contract.yaml#flags.risks, DEC-06, note `specs-pins-and-release`
   Gap: `flags.risks` is empty (`contract show` reports `risks: []`) and note `specs-pins-and-release`/DEC-06 claim the rollback plan is recorded in RSK-05, but no RSK-05 exists; `jaiship brief change GH-664` still reports `irreversible unmet: a rollback plan, sign-off`. Non-material reason: DEC-06 and the measurement-and-rollout note already state the normal-revert rollback, so no ticket requirement is unproven; it would be material if the rollback plan were absent or a gate read a stored risk entry.
   Suggested remediation target: contract
   Suggested fix: add the rollback plan as `flags.risks` RSK-01 (statement + mitigation) through `contract set`, or remove the dangling RSK-05 references.

5. [useful|minor] system_spec_consistency — packages/cli/src/production.ts, goal.docs, feature-quality-gates-and-pr.md:47, feature-verify-gates.md:136-150
   Gap: The production recorder change mints a marker and passes `JAISHIP_BUILD_INVOCATION_TOKEN` in shipped product code, writing `tmp/tmpdir/build-once-invocations/` in every target/adopter repository, but `goal.docs` lists only the two monorepo/config specs and the recorder specs do not state the marker/token behavior; DEC-05 does not state the marker path resolution base (target repo root vs process cwd) or adopter-repo scratch handling. Non-material reason: existing recorder specs remain factually true and ticket AC-06 limits docs reconciliation to the two named specs; it would be material if recorder step/verdict/bound semantics changed or a doc-conformance pin required updating.
   Suggested remediation target: contract
   Suggested fix: decide and record the marker resolution base and adopter impact, and either add the recorder spec(s) to the docs update or explicitly record why they stay unchanged.

6. [useful|minor] test_traceability — chg-GH-664-contract.yaml#PROOF-05/TC-05
   Gap: PROOF-05 declares `expectedOnBase: green`, but its TC-05 adds a GH-664 case in `tests/structure/build-artifact-entry.test.ts` asserting the six package build scripts route through `scripts/gate/build-once.ts`; base scripts are `tsc -p tsconfig.json` (core adds exports-parity), so that new case fails on base. The declaration should be `red` for the new assertion.
   Suggested remediation target: contract
   Suggested fix: set PROOF-05 `expectedOnBase` to `red` or split the existing green regression obligations from the new GH-664 assertion.

## Verdict

NOT_READY: 3 material findings (RFIND-01, RFIND-02, RFIND-03) fail ac_quality, plan_coverage and cross_artifact_consistency. Next: `@pm` reopens the `contract` state naming the blocking RFIND(s), `@contract-author` revises the contract through `contract revise`, then a further pre-code reading round is requested with `jaiship review rounds allowed GH-664 --reader pre-code-reader --round 2`.
