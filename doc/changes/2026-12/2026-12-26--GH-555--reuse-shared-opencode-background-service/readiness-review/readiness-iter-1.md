# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-555
Date: 2026-12-26
Pause Required: no

Reader: pre-code-reader (round 1)
Contract revision: 3 (`sha256:c92b647de1d21eddd1f492c98408902d100750bd08e9de73204aed5fabbc1f98`)
Reviewed at: `4d50e8d3e` (findings commit `7231dd265`)
Bundle observed: `sha256:b560ffe72d9eff34f5763f2e054e5930b83444076066e3343d9c1e5949582f6f` (revision=3; ticket section was not served by the bundle and was read directly with `gh issue view 555`)

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Reproduction
Established:
- Ticket `GH-555` (OPEN, labels `change`, `priority:medium`, milestone M6) reports every lane running `opencode --standalone run ...` with a private `serve --stdio` server (~320-340 MB RSS each), declares `managed-background-service` and `running-server-client` in `packages/core/src/contracts/harness.ts:823-839`, notes `PRODUCTION_OPENCODE_ARGS` hardcodes `--standalone` (`packages/cli/src/production.ts:3362-3366`) and the adapter refuses other modes (`packages/adapters/src/harness/opencode.ts:553-555`), and cites an external workspace-local shim; expected: choose a supported shared mode (or document why unsafe/bounded), measure memory/CPU across concurrent lanes, and remove the need for the shim.
- `packages/core/src/contracts/harness.ts:823-839` declares three ordered modes with `HARNESS_MODE_SURFACES`; `DEFAULT_HARNESS_MODE` is currently `per-invocation-private-server`; no `SUPPORTED_HARNESS_MODES` exists. `packages/core/src/domain/harness-mode.ts:68-71` accepts only the default and refuses with singular `availableMode`; `packages/core/src/config/harness.ts:113-116` accepts all three declared `HARNESS_MODES` values and defaults to `DEFAULT_HARNESS_MODE`; `packages/core/src/config/defaults.ts:99` ships per-invocation.
- `packages/adapters/src/harness/opencode.ts:532` defaults mode, `preSessionRefusal` (:540-559) refuses `resolvedMode !== DEFAULT_HARNESS_MODE` with old available-mode summary, and terminate (:898) uses exact-pid when mode is not default and group-content otherwise. `harnessFor` (`production.ts:11331-11415`) passes only `PRODUCTION_OPENCODE_ARGS`; `dispatchVersionGate` (:11292-11302) hardcodes per-invocation fallback; non-admission callers call `harnessFor(settings.kind)` at `production.ts:13490,13519,13884,14047,14252`; `dispatchComposition` (:13821) is constructed in `runLane`; `resolveProductionHarnessSettings` accepts `running-server-client` from config.
- `tests/checks/decision-record.test.ts:144-149` pins `DEFAULT_HARNESS_MODE === per-invocation-private-server` and TDR-0042's chosen mode; TDR-0042 is Proposed with C-1 ("Exactly one mode is the default and the others refuse", lines 102-104) and its revisit trigger requires a new record and constant move in one commit (line 52). TDR-0100 is absent; highest existing index record is TDR-0099.
- `tests/structure/changeset-additivity.test.ts:125-129` asserts only `parsed.body.trim().length === 0` (empty-body refusal), not that a body names the change or rollback plan; `validAddedText` defaults to `"A release note."` (:213). The test file is absent from PH-03 paths. `.changeset/config.json` fixes the five packages; 64 changesets are pinned.
- Current-truth docs carrying old statements are in `goal.docs`/PH-03 except `doc/quality/test-specs/test-spec-dispatch-engine.md:33,150`, which state only `per-invocation-private-server` is composed and describe the default-mode peak-isolation session (`--standalone`) and clean-group signal; the page is Current (`last_updated: 2026-12-26`) and pinned by doc-conformance metadata/phrases but not by those sentences.
- `doc/spec/features/feature-peak-pausing.md:78` and `feature-harness-adapters.md:246` also need the mode-based stop wording; `feature-result-contract.md:269`, `feature-config-layer.md:450`, `feature-dispatch-engine.md:124`, `feature-adapter-conformance.md:51` and `glossary.md:37` carry the old default/refusal wording. No tracked workspace-local shim exists (`git ls-files` search found none).
- `jaiship plan validate GH-555` => valid, artifact `yaml:chg-GH-555-contract.yaml`, tier=full, readyForDevelopment=true. `jaiship lint change GH-555` was run before this review (recorded gate outcome; no contract edit). No prior readiness records or findings existed; `jaiship review rounds allowed GH-555 --reader pre-code-reader --round 1` => allowed=yes, material_findings=0, ceiling=3.

Could not establish (recorded as gaps, not assumptions):
- Live OpenCode background-service liveness/state (`opencode service status` is not in the repository commandPolicy allowlist `.jaiship/config.yaml:216-223`) and real concurrent-lane RSS/CPU values; the change's measurement is necessarily a host manual artifact (PROOF-22). The ticket's cited central service `http://127.0.0.1:49374` was not probed.
- The actual external workspace-local shim file (not in this repository; NG-02 leaves operator host cleanup out of scope).
- A bundle-served ticket section: the bundle answered `change.schema.invalid` / ticket not served; the ticket was reproduced through `gh issue view 555` and the same facts were checked in files.

## Findings

1. [material|major] (RFIND-01) cross_artifact_consistency — contract `API-03`, `DEC-03`, `NG-01`, `PH-02-S02` (`chg-GH-555-contract.yaml:41,90,249`)
   Gap: `harnessFor(kind, gate?)` is required to resolve the effective mode from gate, dispatch facts, resolved harness settings, or default, and pass that mode with its matching spawn/resume/list args in every composition. The config resolver accepts all three declared modes (`packages/core/src/config/harness.ts:113-116`), including `running-server-client`, while `PRODUCTION_OPENCODE_ARGS_BY_MODE` is declared with entries for only the two supported modes. Non-admission compositions call `harnessFor(settings.kind)` without a gate (`production.ts:13490,13519,13884,14047,14252`) and `dispatchComposition` constructs it eagerly in `runLane` (`production.ts:13821`), so a configured `running-server-client` has no matching args: a strict `Record<HarnessMode, ...>` type fails, or an index/spread yields undefined and crashes before the intended refusal or stop. The contract does not define the fallback/refusal for this accepted configuration value, yet AC-02/AC-05 require running-server-client to be refused at admission naming requested and supported modes.
   Suggested remediation target: contract
   Suggested fix: Specify in API-03/DEC-03 how `harnessFor` handles an unsupported resolved mode (e.g., map args only for `SUPPORTED_HARNESS_MODES`; for `running-server-client` pass the mode so `preSessionRefusal` refuses spawn with `harness.mode.unavailable`, and keep terminate exact-pid; or refuse before constructing), state the `PRODUCTION_OPENCODE_ARGS_BY_MODE` typing/entry rule, and add an AC/proof/PH-02 step/test covering configured running-server-client through operator stop and coordinator/capability compositions.

2. [material|major] (RFIND-02) test_traceability — contract `PROOF-21`, `AC-09`, `DEC-10`, `DEC-08` (`chg-GH-555-contract.yaml:141,62,104,100`)
   Gap: PROOF-21 (`requiredForMerge: true`) asserts that `bun test tests/structure/changeset-additivity.test.ts` exits 0 "accepting a valid added changeset ... with ... a non-empty body naming the change and rollback plan". The cited test only rejects an empty trimmed body (`tests/structure/changeset-additivity.test.ts:125-129`); any non-empty body passes, and the default fixture body is `"A release note."` (:213). The test file is not in PH-03 paths, so the coder cannot add a rollback-plan assertion there without editing an undeclared path. DEC-08 requires every proof predicate to state the exact assertions of its cited test case; this predicate rests on a false assertion claim and the gate would pass with the DEC-10/AC-09 rollback-plan requirement unproven.
   Suggested remediation target: contract
   Suggested fix: Either correct PROOF-21 to the test's actual assertions (five packages at minor, testkit absent, non-empty body, baseline digests, no version hand-edit) and add a separate contract-owned verification for the specific GH-555 body wording (or declare the test path in PH-03 and add a GH-555-specific assertion), and align AC-09/DEC-10/PH-03-S03 wording.

3. [useful|minor] (RFIND-03) plan_doc_update_coverage — contract `goal.docs`, `AC-08`, `PH-03-S01` (`chg-GH-555-contract.yaml:18,61,303`)
   Gap: `goal.docs` and PH-03 omit the current-truth quality test spec `doc/quality/test-specs/test-spec-dispatch-engine.md`. Its line 33 says "only `per-invocation-private-server` is composed, so the declared shared-server modes are asserted at the seam and their admission refusal"; line 150 describes `tests/behaviour/dispatch-peak-isolation.test.ts` with a `--standalone` default-mode session and "a clean group still gets the group signal". Both become false after GH-555 (managed default supported, exact-pid default stop, explicit per-invocation group rule). No gate or doc-conformance pin asserts these sentences, so this is non-material current-doc drift under the stated bar, but the page needs a PH-03 update (and frontmatter/metadata).
   Suggested remediation target: contract
   Suggested fix: Add `doc/quality/test-specs/test-spec-dispatch-engine.md` to `goal.docs` and PH-03-S01 paths/action; update lines 33 and 150 to the supported-mode set and mode-based stop targeting, and add the GH-555 phrase pin.

4. [useful|minor] (RFIND-04) dod_defined — contract `DEC-07`, `PROOF-22`, `PH-03-S02` (`chg-GH-555-contract.yaml:98,142,314`)
   Gap: DEC-07 requires the measurement artifact to record "method, commands, load, RSS and CPU observations", but PROOF-22's predicate and PH-03-S02 omit the commands and any concrete sampling procedure (lane count/naming, sampling tool, duration, how the shared service is exercised against per-lane servers). The obligation is manual with `requiredForMerge: false`, so the artifact can be committed with generic prose or invented values while the ticket's "measure the memory/CPU effect across concurrent lanes" remains weakly evidenced.
   Suggested remediation target: contract
   Suggested fix: Add the concrete measurement command/procedure and load definition to DEC-07, PROOF-22 and PH-03-S02 (e.g., two/three concurrent lanes per mode, sampling RSS/CPU of lane clients and servers over a stated window, with no absolute host paths), and have PH-03-S03 verify the artifact's required sections against that rubric.

5. [useful|minor] (RFIND-05) decision_capture — contract `DEC-01`, `DEC-05`, `PH-01-S01`, `PH-02-S02` (`chg-GH-555-contract.yaml:86,94,179`)
   Gap: DEC-01/DEC-05 scope TDR-0100's amendment to TDR-0042's "default clause", but TDR-0042 C-1 (`doc/decisions/TDR-0042-opencode-integration-mode.md:102-104`) and its decision statement (:196) also require every non-default requested mode to refuse `harness.mode.unavailable` with a single available mode. GH-555 makes `per-invocation-private-server` supported alongside managed, so TDR-0100 should expressly amend C-1, the decision statement and verification criteria, not only the default value. TDR-0042's revisit trigger (:52) also states the new record and `DEFAULT_HARNESS_MODE` move "in one commit", while PH-01/PH-02 separate TDR-0100 from the constant move.
   Suggested remediation target: contract
   Suggested fix: Broaden the TDR-0100 amendment scope to name TDR-0042 C-1, decision statement and verification criteria explicitly; state in DEC-05/PH-01/PH-02 how the one-commit revisit condition is satisfied (or record the phase-split rationale), and add a decision-record assertion covering the scoped amendment.

6. [useful|minor] (RFIND-06) cross_artifact_consistency — contract `PROOF-07`, `API-02`, `API-04`, `DEC-08` (`chg-GH-555-contract.yaml:127,41,44`)
   Gap: PROOF-07 states that the running-server-client spawn refusal carries "four-member detail with requested running-server-client", while the adapter's `failure()` (`packages/adapters/src/harness/opencode.ts:294-307`) returns only `kind/code/summary/status/field` and `preSessionRefusal` (:552-556) returns that shape. Four-member `detail.harness` is asserted via `harnessRefusalDetail` (`tests/behaviour/harness-mode-refusal.test.ts:35-50`) or produced at dispatch envelope projection; if read literally the predicate would require changing the adapter error shape not in the contract.
   Suggested remediation target: contract
   Suggested fix: Clarify PROOF-07 so it says the spawn refusal asserts code/summary/zero invocations, and the four-member detail is asserted through `harnessRefusalDetail` with requested running-server-client; avoid implying the raw adapter failure carries `harness`.

## Required Before Delivery
- Resolve both material findings: RFIND-01 (define harnessFor/args behavior for configured `running-server-client` in non-admission compositions and cover it) and RFIND-02 (align PROOF-21 with what the cited test actually asserts and preserve a real rollback-plan check).
- Address RFIND-03..RFIND-06 or record a reasoned PM deferral; they do not block the gate by themselves.

## Next
`jaiship workflow reopen GH-555 contract --reason RFIND-01` (RFIND-02 blocks with it). After the contract revision: request round 2 with `jaiship review rounds allowed GH-555 --reader pre-code-reader --round 2` (round 2 is earned by this round's material findings; ceiling 3).
