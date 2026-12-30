# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-443
Date: 2026-12-30
Pause Required: no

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

## Reproduction (read-only)
Established:
- Ticket `gh issue view 443 --repo juliusz-cwiakalski/agentic-delivery-os --json title,body,labels,milestone,state`: state OPEN, labels `change` and `priority:low`, milestone `M6: Efficient change delivery`; body states archive and unpack evidence with metadata as one package, export to another place, video as a kind of evidence, done when unpacked change restores evidence byte-for-byte 100 percent, with non-goals T5 vault commands/retention/caps, independent collector identity and cost records. Contract goal, AC-01..AC-04, AC-05 and NG-01..NG-04 address every ticket requirement and non-goal.
- Bundle `jaiship context bundle --for pre-code-reader --ref GH-443`: shape `phased`, flags `irreversible, contract, thin-coverage, first-of-a-kind`, revision 4, missing none. `jaiship plan validate GH-443`: valid, artifact `yaml:chg-GH-443-contract.yaml`, tier full, readyForDevelopment=true. `jaiship lint change GH-443`: pass (warnings only, including ci-mirror-missing on new bun test command cants and oversized corpus skips). `jaiship preflight GH-443`: pass, 8 checks, 0 misses (citations 32, commands 68, obligations 10, gates 0; every cited command ran exit 0 on base). `jaiship brief change GH-443`: flag add-ons listed; contract consumer check (PH-05-S03/cmd-consumer-check), thin-coverage characterization baseline (PH-01-S03/cmd-characterization-baseline) and irreversible rollback plan (DEC-08/AC-08) are recorded, owner sign-off and pre-code reader remain lifecycle gates.
- Facts checked against tree: `packages/core/src/contracts/evidence.ts` has the five T5 constants and five-operation `EvidenceVaultStore` / nine-member `EvidenceVaultRules` with no kind vocabulary or package/archive/export/unpack surface; `domain/evidence-vault.ts` `validateEvidencePut` accepts any single-line kind up to 128 chars; adapter `createNodeEvidenceVaultStore` is explicitly typed `: EvidenceVaultStore` and returns `{vaultRoot, put, show, get, list, keep}`; CLI `evidence` has five verbs, positionals max 3 and the reported flags; help `m6PageEntry("evidence")` at help.ts:1812, production passes `evidenceRuntime` at production.ts:20027, edge mounts at edge.ts ~8019; prompt-required inventory has 44 families with `evidence` at index 41; `tests/fixtures/help-guide/coverage.json` has 44 commands; store-test-classification pins 2004/2002/415 (lines 310-351); changeset baseline pins 64 changesets and five fixed packages at 0.0.0; `.jaiship/config.yaml` surfaceMap flags and commandPolicy allow list match VFACT-07; all 26 declared work paths exist on base except the added changeset `.changeset/gh-443-evidence-vault-archive-export-video-minor.md` (created PH-05-S02 before PH-05-S04 runs TC-06).
- Doc/pin reality: `tests/checks/t5-current-truth.test.ts:177` pins `| \`evidence\` | \`put\`, \`show\`, \`get\`, \`list\`, \`keep\` |`, line 222 and `tests/checks/doc-conformance.test.ts:2221` pin the registry row `evidence | put, show, get, list, keep | delivered by GH-438`; `tests/fixtures/ports/v1-contract-inventory.json` contains both `evidence.ts` and `index.ts` module export lists and `port-contract-inventory.test.ts` compares every modules entry in both directions; `.opencode/agents/doc-syncer.md` allowed surface omits `doc/planning/**` and its safety rule forbids touching source code/tests; `.opencode/agents/pm.md:436` dispatches an `executor: doc-syncer` phase to `@doc-syncer`.

Could not establish:
- No implementation exists yet (pre-code), so runtime archive/export/unpack/video behavior cannot be reproduced beyond source/spec reads; full `pnpm check` was not run (preflight cited commands and gates passed).

## Findings
1. [material|major] plan_coverage, cross_artifact_consistency — chg-GH-443-contract.yaml#PH-04 (line 254) (RFIND-01)
   Gap: PH-04 declares `executor: "doc-syncer"` but five of its eleven paths are outside that role's allowed surface: `doc/planning/oss-tooling/cli-command-registry.md` and `doc/planning/oss-tooling/milestones/m6/commands/evidence.md` (`doc-syncer.md` allowed surface and Safety rule list only doc/00-index, doc/guides/**, doc/overview/**, doc/spec/**, doc/contracts/**, doc/domain/**, doc/quality/**, doc/ops/**, doc/diagrams/**, doc/decisions/**; `doc/planning/**` is absent), and `tests/checks/t5-current-truth.test.ts`, `tests/checks/doc-conformance.test.ts`, `tests/checks/help-guide-coverage.test.ts` (tests are source code; Safety rule says "Never touch source code"). `pm.md:436` dispatches an `executor: doc-syncer` phase to `@doc-syncer`, so PH-04 cannot be executed as declared.
   Suggested remediation target: contract
   Suggested fix: change PH-04's executor to `coder`, or split PH-04 so `doc-syncer` edits only allowed docs (`doc/spec/**`, `doc/00-index.md`, `doc/overview/**`) and a coder phase owns the `doc/planning/**` page/registry edits and the three test-pin updates.

2. [material|major] plan_coverage — chg-GH-443-contract.yaml#PH-01-S01, PH-01-S02, PH-02-S01, PH-03-S01 (line 128) (RFIND-02)
   Gap: PH-01-S01 adds required `EvidenceVaultRules.packageBytes/parsePackage` and `EvidenceVaultStore.archive/export/unpack` to `contracts/evidence.ts`, but their implementations land in later steps/phases: `evidenceVaultRules` is explicitly typed `: EvidenceVaultRules` (`domain/evidence-vault.ts:420`) and is not updated until PH-01-S02, and `createNodeEvidenceVaultStore` is explicitly typed `: EvidenceVaultStore` (`adapters/host/evidence-vault.ts:162`) yet gains archive/export only in PH-02-S01 and unpack only in PH-03-S01. Consequently `pnpm typecheck` (cmd-typecheck) fails at PH-01-S01, at PH-01 phase verify and again at PH-02 phase verify; the plan cannot pass its own step/phase verify commands in phase order.
   Suggested remediation target: contract
   Suggested fix: stage the type surface with the implementations (add the rules members in the step that implements them and store methods with their phases, or declare new interface members optional until all phases land) so every phase's cmd-typecheck gate passes in sequence.

3. [material|major] ac_quality, cross_artifact_consistency — chg-GH-443-contract.yaml#AC-06, PROOF-06, TC-05, PH-04-S02, PH-05-S01 (line 44) (RFIND-03)
   Gap: AC-06 says the feature specs, registry, index and glossary "state the new behavior consistently with all existing pinned phrases preserved", PROOF-06/TC-05/PH-05-S01 repeat "retaining/preserving existing pinned phrases", and PH-04-S02 requires keeping "every existing five-verb and refusal phrase". This contradicts the change's own required edits: the exact pinned rows `| \`evidence\` | \`put\`, \`show\`, \`get\`, \`list\`, \`keep\` |` (`tests/checks/t5-current-truth.test.ts:177`) and `\`evidence\` | \`put\`, \`show\`, \`get\`, \`list\`, \`keep\` | delivered by GH-438` (`t5-current-truth.test.ts:222`, `tests/checks/doc-conformance.test.ts:2221`) must be replaced with the eight-verb truth, and the M6 page's "exposes five verbs" prose must be superseded. The literal conjunction in AC-06 cannot be satisfied and would make TC-05 contradictory.
   Suggested remediation target: contract
   Suggested fix: reword AC-06/PROOF-06/TC-05/PH-04-S01/PH-05-S01/PH-04-S02 to preserve every existing pinned phrase not superseded by the eight-verb truth, name the two old-row pins that must be updated, and drop "every existing five-verb phrase" from PH-04-S02.

4. [useful|minor] cross_artifact_consistency — chg-GH-443-contract.yaml#DEC-03 (line 70) (RFIND-04)
   Gap: DEC-03 contains the self-contradictory clause "write no package for an empty change; an empty change writes a valid package with empty entries". AC-01/PROOF-01/TC-01 unambiguously require a valid zero-entry package.
   Suggested remediation target: contract
   Suggested fix: delete "write no package for an empty change;" from DEC-03.

5. [useful|minor] plan_doc_update_coverage — chg-GH-443-contract.yaml#goal.docs (line 17) (RFIND-05)
   Gap: `goal.docs` lists only the four feature specs, while PH-04 also edits `doc/00-index.md`, `doc/overview/glossary.md`, `doc/planning/oss-tooling/cli-command-registry.md` and `doc/planning/oss-tooling/milestones/m6/commands/evidence.md`. The explicit declaration of updated system docs is incomplete even though the work paths name them.
   Suggested remediation target: contract
   Suggested fix: add the four additionally edited docs to `goal.docs`.

6. [useful|minor] plan_coverage, test_traceability — chg-GH-443-contract.yaml#PH-01-S02 (line 135) (RFIND-06)
   Gap: PH-01-S02 instructs updating only the `evidence.ts` export list in `tests/fixtures/ports/v1-contract-inventory.json`, but PH-01-S01 re-exports the new names through `packages/core/src/contracts/index.ts`, and `tests/structure/port-contract-inventory.test.ts` compares every module in the fixture including `index.ts` in both directions. Following the step literally leaves `modules["index.ts"]` stale and fails the PH-01 cmd-inventory verify.
   Suggested remediation target: contract
   Suggested fix: extend PH-01-S02 to update both the `evidence.ts` and `index.ts` export lists in the fixture for every new re-exported name.

7. [useful|minor] test_traceability — chg-GH-443-contract.yaml#API-2, PH-02-S01, AC-03, PROOF-03, TC-03 (line 160) (RFIND-07)
   Gap: API-2 and PH-02-S01 require `get --out` to write raw bytes "outside vaultRoot", but AC-03, PROOF-03 and TC-03 assert only the existing-destination refusal and never a refusal for a `get --out` destination resolving inside the vault root; that declared safety property has no criterion or proof obligation.
   Suggested remediation target: contract
   Suggested fix: add the vault-root destination refusal for `get --out` to AC-03/PROOF-03/TC-03 (or remove the "outside vaultRoot" requirement from API-2/PH-02-S01).

## Next
- Verdict fail closes round 1; reopen `contract` for RFIND-01..RFIND-03 (material) and revise the contract. RFIND-04..RFIND-07 are non-material improvements. No pause flag; no escalation changes the active flags (`contract` is already active). Next command: `jaiship workflow reopen GH-443 contract --reason RFIND-01`.
