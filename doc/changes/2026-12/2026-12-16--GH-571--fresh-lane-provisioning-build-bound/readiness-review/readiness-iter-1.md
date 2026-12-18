# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-571
Date: 2026-12-16
Pause Required: no

Reader: pre-code-reader, round 1. Bundle read at `shape=phased flags=thin-coverage,irreversible state=pre_code_read revision=3 bundle=sha256:0446621159b6c24b20839487327fd68cfd22c48fe911e5d4a493731670d569ce` (`missing: ticket` — the tracker read was not supplied; the ticket was read directly).

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: FAIL

Findings: 9 raised — 3 material (RFIND-01, RFIND-02, RFIND-03), 5 useful (RFIND-04 … RFIND-08), 1 cosmetic (RFIND-09). Recorded in one batch, commit `10048080b`.

## Reproduction performed
- Loaded ticket `GH-571` with `gh issue view 571 --repo juliusz-cwiakalski/agentic-delivery-os`: five consecutive `worktree-provision-refused` refusals on 2026-12-16 (build b705394) at the 30 s build bound, owner default 120 s declared by a configuration key, five acceptance criteria, the per-attempt NFR wording, and the done boundary (ten lanes configured, five running tests, three consecutive fresh dispatches admitted; measured by the operator at the gate and recorded on the ticket).
- Read the bundle header and the seven served sections with `jaiship context get GH-571 --section <id> --role pre-code-reader` (goal, facts, criteria, decisions, proofs, work, flags). `jaiship brief change GH-571` reports the read telemetry over target (3 bundles, 7 fetches) — the over-read is the reader's, not a finding against the change.
- Established the ticket's reported behaviour by file reads: `packages/cli/src/production.ts:435` imports `CLOSEOUT_OPERATION_TIMEOUT_MS`; `provisionWorktree` (`:7576-7590`) passes it as `timeoutMs`; `provisionLaneWorktree` (`:7036-7066`) gives both children `timeout: input.timeoutMs` and builds the refusal detail with the step, the `timed out`/`exit` fact, `<timeoutMs> ms bound` and the stderr tail — no elapsed time, no retry path. `packages/core/src/contracts/closeout.ts:171` is `30_000`. `packages/core/src/domain/lane-worktree-plan.ts:33-45` fixes the argv (`pnpm install --frozen-lockfile`, then `run build`). `packages/adapters/src/host/index.ts:39-95` enforces `options.timeout` with an unclamped timer and reports `timedOut`. `packages/core/src/app/dispatch.ts:1249-1258` wraps the detail unchanged into `dispatch.session.spawn-failed` (VFACT-02, -03, -06 hold).
- Verified the config facts: `packages/core/src/config/catalog.ts:598-620, 982-1096` declares ten lane keys and whitelists exactly those in `resolveLaneSettings`; `packages/core/src/config/defaults.ts:106-117` maps them (VFACT-04 holds). Spec lines quoted by VFACT-09 hold (`feature-dispatch-engine.md:235-236, 1662, 1666`; `feature-config-layer.md:476-489`; `feature-doctor.md:375`).
- Ran, all policy-admitted and green on base: `bun test tests/behaviour/config-lane.test.ts tests/behaviour/config-schema.test.ts tests/checks/dispatch-contract-invariance.test.ts tests/checks/config-default-positions.test.ts` → 106 pass, 0 fail; `bun test tests/behaviour/dispatch-worktree-lifecycle.test.ts` → 11 pass, 0 fail.
- Ran `jaiship plan validate GH-571` → `verdict=valid artifact=yaml:chg-GH-571-contract.yaml tier=full readyForDevelopment=true`; `jaiship review rounds allowed GH-571 --reader pre-code-reader --round 1` → `allowed=yes`; `jaiship blockers list GH-571` → revision 0; `jaiship contract classify GH-571` → one proposal, `first-of-a-kind source=history` on the change's own contract path (RFIND-09).
- Checked and found no gap: `pnpm typecheck` runs `pretypecheck: pnpm build` (`package.json:13, 26-27`), which regenerates the ignored packed config artifacts that `tests/checks/config-default-positions.test.ts:24-25` compares, so PH-01's cited commands can go green without a command the policy refuses. No existing test pins the refusal detail text. The host runner's real kill path is covered at `tests/behaviour/harness-host-stream.test.ts:142-156`.
- Could not reproduce (recorded as gaps, not assumptions): the five refusals — `jaiship dispatch attempts --ref GH-556 --limit 8` answers `attempts=0` in this lane's state view, the dispatch records living in the host store outside this lane; the loaded build duration on this host — neither the ticket nor the contract records one; the operator's effective `queue.lease-ttl` and `lane.max-concurrent-lanes` — the repository's `.jaiship/config.yaml` sets neither.

## Findings

1. [material|major] RFIND-01 ac_quality (also cross_artifact_consistency) — `chg-GH-571-contract.yaml`#AC-02 (line 39), API-1 (28), DEC-01 (67), PROOF-02/TC-02 (83, 91), PH-01-S01/S02 (111, 117), RSK-03 (218)
   Gap: every one of these requires that a non-number value (the string `'120000'`) fails `config.value.invalid` naming `lane.provisioning-bound`. The delivered config layer refuses a wrong-typed number key at the schema layer with a keyless failure: `packages/core/src/config/resolver.ts:265, 428` raise `config.value.invalid` with no key, and the committed precedent `tests/fixtures/config/lane.ts:210-219` (`resume-start-bound-string`, GH-426 review F-1) expects the branch-named failure while only the integer-domain cases name the leaf key. A test written to PROOF-02 cannot pass inside NG-03 (no resolver change, no new error identity), so TC-02 as phrased stalls PH-01.
   Suggested remediation target: contract
   Suggested fix: split the clause — `0`, `-1`, `1.5` name `lane.provisioning-bound`; a non-number value is refused at the schema layer as `config.value.invalid` without a leaf key — and carry the split through AC-02, API-1, DEC-01, PROOF-02, TC-02, PH-01-S01/S02, RSK-03 and the fixture case.

2. [material|major] RFIND-02 system_spec_consistency (also cross_artifact_consistency, decision_capture, spec_completeness) — `chg-GH-571-contract.yaml`#DEC-01 (line 67) versus `packages/core/src/app/dispatch.ts`:1164, 1249, 1761, 1914-2442; `packages/core/src/contracts/queue.ts`:51; `packages/core/src/config/defaults.ts`:120; `packages/core/src/app/queue.ts`:1287; `packages/cli/src/production.ts`:7155-7160; `doc/spec/features/feature-dispatch-engine.md`:462-471
   Gap: DEC-01's default is 120 s per child step, about 240 s per attempt with the worktree add. The lane lease is claimed before provisioning with `queue.lease-ttl` (default `90_000`) and is never renewed between the claim and the first post-spawn wake: `maybeRenewLease()` is called only at `dispatch.ts:1914, 2024, 2102, 2190, 2417, 2442`, all after `ports.harness.spawn` (`:1761`), which follows `ports.provisionWorktree()` (`:1249`). A lease at or over its TTL "is not active on any path" (spec `:462-463`; `queue.ts:1287`; `production.ts:7155-7160` drop stale leases from lane-cap admission, whose comment relies on "a live lane with no record yet (still provisioning)"). A provisioning the new bound admits — install plus build over about 90 s — therefore leaves the lane uncounted by `lane.max-concurrent-lanes` and open to a same-ref stale takeover; after a takeover the first invocation's renewal is `not-owned` (`dispatch.ts:1230`) and it ends `dispatch.state-unverified` with no owner act (`:2062, 2588`). Today's 2 × 30 s bound keeps provisioning inside the TTL, so the window is opened by this change's default. The contract carries no fact, decision, risk, criterion or proof for the coupling. Conditional on a concurrent dispatch or a full cap; not reproduced live.
   Suggested remediation target: contract
   Suggested fix: add a VFACT for the lease TTL and the no-renewal window; decide the treatment — one renewal after a successful fresh provisioning before the first spawn (touches core dispatch lease behaviour, beyond the ticket's stated scope and NG-03: the PM asks the owner or files a follow-up ticket; `gh issue list --search "lease provisioning renew in:title,body"` found none), or a documented `queue.lease-ttl` above the worst case with the operator guidance; add the criterion/proof and the spec row.

3. [material|major] RFIND-03 spec_completeness (also dod_defined) — `chg-GH-571-contract.yaml`#proofs (line 81), DEC-01 (67), OQ-02 (78), RSK-01 (216) versus ticket `GH-571` "Done boundary" and "Latency and load"
   Gap: the ticket's done boundary (ten lanes configured, five running tests, three consecutive fresh dispatches admitted) and the NFR "the bound is at least what an unloaded build needs on this host, plus the margin the contract derives from its measurements" have no obligation. All seven proofs are `test` or the CI gate; none uses the `manual` method the schema admits (`schemas/contract.schema.json:434`) for the operator measurement the ticket assigns to the gate. DEC-01's margin is the owner's 4× number with no measurement recorded — the ticket gives only builds "close to the bound" under light load and no loaded duration. OQ-02 and RSK-01 mention the operator gate in prose only, and `jaiship brief change GH-571` lists no open item, so `dod_check` can pass with the done boundary never measured.
   Suggested remediation target: contract
   Suggested fix: add a `manual` proof obligation naming the measurement (recorded on the ticket), state in DEC-01 that `120000` is the owner's number pending it, and carry the operator hand-off in pm-notes.

4. [useful|minor] RFIND-04 decision_capture — `chg-GH-571-contract.yaml`#DEC-01 (line 67), AC-02 (39), PROOF-03 (84)
   Gap: the contract never says whether the bound is per child step or per attempt. The ticket's NFRs read per attempt ("a refused attempt costs one bound instead of 2.5 minutes"; "a fresh lane is admitted within the declared bound"); DEC-01 and AC-02 wire it per step, so a hung build after a normal install refuses at about 2.5 minutes and a hung install plus hung build at about 4 minutes under the default. Would be material if the owner confirms the per-attempt reading.
   Suggested remediation target: contract
   Suggested fix: record the per-step reading and its worst case in DEC-01 and reconcile the `feature-dispatch-engine.md` bound row with the ticket wording.

5. [useful|minor] RFIND-05 plan_doc_update_coverage — `chg-GH-571-contract.yaml`#goal.docs (line 17), AC-06 (43), PH-04-S01 (173)
   Gap: `goal.docs` and PH-04 omit `doc/quality/test-specs/test-spec-dispatch-engine.md`, which describes `tests/behaviour/dispatch-worktree-lifecycle.test.ts` as a stub-provisioner engine-seam fixture (lines 52, 146) and carries a "contracts under test" entry per delivered change (GH-426 line 28, GH-495 line 30, GH-528 line 31); `doc/documentation-handbook.md:396, 525` requires test specs aligned with the contract's criteria and proofs. Would be material if a conformance or reconciliation case pinned the lifecycle suite's description.
   Suggested remediation target: contract
   Suggested fix: add the GH-571 test-spec entry to PH-04 paths and AC-06.

6. [useful|minor] RFIND-06 plan_coverage — `chg-GH-571-contract.yaml`#PH-03 (line 146), PH-01-S02 (117)
   Gap: the `thin-coverage` add-on is "characterization tests first" (`packages/core/src/domain/change-brief.ts:188`; `jaiship brief change GH-571` reports it unmet), but PH-03's red-on-base refusal and rollback cases (TC-04, TC-05) run after PH-02 rewrites the refusal detail, and PH-01-S02 updates the lane-key pins after PH-01-S01 changes the catalog.
   Suggested remediation target: contract
   Suggested fix: order the characterization cases before the code they pin, or state in the contract how the add-on is met.

7. [useful|minor] RFIND-07 ac_quality — `chg-GH-571-contract.yaml`#DEC-02 (line 69), API-2 (29), AC-04 (41), PROOF-05 (86), PH-02-S01 (138)
   Gap: the retry path ("re-run `jaiship dispatch <ref>` and raise `lane.provisioning-bound`") is added to every child failure, including a non-timeout exit where raising the bound is the wrong remedy. Would be material if the spec's refusal statement pinned the unconditional hint.
   Suggested remediation target: contract
   Suggested fix: gate the raise-the-bound clause on `ran.timedOut`; keep only the re-run clause for an exit failure.

8. [useful|minor] RFIND-08 test_traceability — `chg-GH-571-contract.yaml`#PROOF-04 (line 85), PROOF-01 (82), TC-03 (92), TC-04 (93), DEC-03 (71)
   Gap: the injected clock that simulates the slow child also ages the lane lease claimed before provisioning (`queue.lease-ttl` default 90 s). In TC-04 the clock reaches the bound (90 000 ms with the declared override), so "no live lane lease" holds for a stale lease even when the release fails; PROOF-01 and TC-03 break for any simulated build past the TTL.
   Suggested remediation target: contract
   Suggested fix: assert the release by its lease record, keep the simulated durations under the TTL, or declare `queue.lease-ttl` in the fixture.

9. [cosmetic|nit] RFIND-09 process — `packages/cli/src/commands/contract.ts` (`contract classify`), outside the change's scope
   Gap: `jaiship contract classify GH-571` proposes `first-of-a-kind source=history` for the change's own `chg-GH-571-contract.yaml` path, a tautology for every new change folder. No ticket tracks it; one must be filed. Not to be raised again in a later round.

## Decision routing
- RFIND-01, RFIND-03, RFIND-04 … RFIND-08: `change` — recorded in the contract (and pm-notes for the operator hand-off).
- RFIND-02: `change` first (fact, decision, risk, criterion/proof). If the PM chooses the renewal-after-provisioning route it alters core dispatch lease behaviour beyond the ticket's stated scope and the contract's own NG-03, so the PM asks the owner before widening the scope or files a follow-up ticket; no human input is needed to clear the gate itself.
- The `irreversible` sign-off remains the owner's act due by PR (`jaiship brief change GH-571`: rollback plan and sign-off unmet by position); it is not a readiness blocker.

## Next commands
- `jaiship workflow reopen GH-571 contract --reason RFIND-01` (RFIND-01 blocks; RFIND-02 and RFIND-03 block with it), then the author revises the contract.
- After the revision: `jaiship review rounds allowed GH-571 --reader pre-code-reader --round 2` (round 2 is earned by the material findings of this round; ceiling 3).
