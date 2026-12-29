# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-396
Date: 2026-12-29
Pause Required: no

Contract revision: 5 (shape phased, flags contract, thin-coverage, first-of-a-kind, security, irreversible), state `pre_code_read`.
Bundle: `sha256:72c138967abf487b1cbdfe209c9c2c60f96527785817f4dc3ab277f0491bdb0c` (`jaiship context bundle GH-396 --for pre-code-reader --ref GH-396`: shape phased, flags contract/thin-coverage/first-of-a-kind/security/irreversible, size 38790 B, 142 lines; ticket, goal, facts, criteria, decisions, proofs, work, flags; missing none). Sections were read with `jaiship context get GH-396 --section <id> --role pre-code-reader --reason "DoR review GH-396"`; `jaiship contract show GH-396` confirmed revision 5 and section totals (12 criteria, 10 facts, 12 decisions, 47 proofs, 4 phases, 0 flags).
Plan source: `yaml:chg-GH-396-contract.yaml` (`jaiship plan validate GH-396`: verdict valid, tier full, readyForDevelopment true).
Ticket: read with `gh issue view 396 -R juliusz-cwiakalski/agentic-delivery-os` and `--comments` (all 5 comments, bottom-up: settled design 2026-11-23T20:40Z, ADR-0015 D8/D9 additions, MODEL CHANGE 2026-11-23T22:20Z withdrawing the four-layer order, vocabulary review 2026-11-24, vocabulary amendment 2026-11-24 renaming project->product; newest comment current).

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 3 material (RFIND-01..03), 1 useful (RFIND-04), 0 cosmetic. Recorded in one `review.findings.raised` commit, `57ed8b5ffc5d677fc5bda6296f3e13facdb43b5c`. Findings file `readiness-review/readiness-iter-1-findings.yaml`.

## Findings

### Material

1. [material|major] cross_artifact_consistency — `chg-GH-396-contract.yaml#decisions[DEC-06]`, `#criteria[AC-01]`, `#criteria[AC-06]`, `#proofs.obligations[PROOF-01, PROOF-04, PROOF-07]`, `#work.phases[PH-02-S03, PH-03-S02]` — **RFIND-01**
   Gap: Host-only credential placement is stated but enforced and proven only for repository-local configuration. Ticket comment MODEL CHANGE (2026-11-23T22:20Z) puts profiles, target sets, audiences and bindings in the host layer `<hostStateRoot>/credentials/config.yaml` only and leaves the committed manifest only `integrations.<kind>.host`/`.credential`. Yet DEC-06, AC-06 and PH-03-S02 refuse credential declarations only in repository-local acquisition, while DEC-02/PH-02-S03 add `credentials` and `bindings` as generic top-level production catalog branches with no refusal for repository-committed (`.jaiship/config.yaml`), user-global or system layers. No proof predicate tests refusal there: PROOF-01 names only project-local refusal and "product manifest carrying only integrations coordinates and role requests"; PROOF-04/TC-02 omit committed/user-global placement; PROOF-07/TC-06 are repository-local only. A committed or user-global config declaring `credentials.<integration>.profiles.<role>` or `bindings.<productKey>.<integration>` validates through the catalog and can reach selection while all proofs pass.
   Suggested remediation target: contract (decisions, criteria, proofs, work).
   Suggested fix: define the placement rule for every layer in the pure placement validator and config source (`credentials`/`bindings` accepted only from the host credentials file, `integrations` only from the repository-committed manifest, legacy committed `provider.credentials` still accepted), add the corresponding step and proof/TC assertions for a committed/user-global credentials or bindings refusal.

2. [material|major] plan_coverage — `chg-GH-396-contract.yaml#work.phases[PH-02].steps[PH-02-S02]` — **RFIND-02**
   Gap: PH-02-S02's 1099-character action renders a `step.done` commit body over the 1200-character cap, so `step done GH-396 PH-02-S02` is refused `commit.commitlint-failed` and delivery stalls at PH-02-S02. Evidence: `packages/cli/src/commands/step.ts:724-755` passes the declared action into the step.done context; `packages/core/src/messages/registry.ts:219-239` puts the whole action plus evidence and trailers in the body; `packages/core/src/messages/render.ts:341-342,381-383` appends the trailer block; `packages/core/src/domain/commit-message.ts:128-130` and `packages/core/src/contracts/commit.ts:101` (`COMMIT_MAX_BODY_CHARS = 1200`) refuse the body; `doc/spec/features/feature-commit-primitive.md:243` states the cap. Rendered body: 1098 action paragraph + 86 evidence (three verify lines: `- cmd-contract-inventory: pass`, `- cmd-content-inventory: pass`, `- cmd-config-schema: pass`) + 93 trailers (`Refs: GH-396`, `Step: PH-02-S02`, `Phase: PH-02`, `Role: coder`, `Generated-by: jaiship/0.0.0+templates/1`) + 4 separator newlines = 1281 characters (over cap by 81). `lint change` and `preflight` measure no step action. This repeats the published GH-582 RFIND-09 cap; the other 12 step actions fit (next largest PH-04-S02 915 chars).
   Suggested remediation target: contract (work).
   Suggested fix: shorten PH-02-S02's action to about 1000 characters or fewer and move detail into the phase goal; re-render the step body before the next round.

3. [material|major] plan_coverage — `chg-GH-396-contract.yaml#work.phases[PH-04]` (`executor: doc-syncer`), `#paths` lines 256/268-271, `#steps[PH-04-S02, PH-04-S03]` — **RFIND-03**
   Gap: PH-04 is declared `executor: doc-syncer` but bundles artifacts outside the doc-syncer role surface and an `@decision-advisor` authoring step doc-syncer cannot dispatch. Its paths include `.changeset/gh-396-credential-layers-minor.md` (line 256) and `tests/checks/doc-conformance.test.ts`, `tests/checks/identity-docs.test.ts`, `tests/checks/decision-record.test.ts`, `tests/structure/reference-behavior.test.ts` (lines 268-271). `.opencode/agents/doc-syncer.md:69-79` limits the allowed surface to `doc/**` (no `.changeset` or `tests`), and its `<tools>` at :125-129 grants only glob/read/write/edit with no subagent delegation. PH-04-S02 (line 280) requires `doc/decisions/ADR-0016-credential-layers.md` authored as Proposed "through @decision-advisor", and the ticket requires ADR authoring through `@decision-advisor`; precedent dispatches decision authoring from a coder/orchestrator phase (GH-555 PH-01; `.opencode/agents/coder.md:72,194`) and previous changesets in coder phases (GH-582 PH-04, GH-594 PH-05). Following the role rule, doc-syncer cannot create the changeset or dispatch `@decision-advisor`, so PH-04 stalls or the ticket's ADR rule is broken.
   Suggested remediation target: contract (work).
   Suggested fix: split PH-04 so doc-syncer touches only docs/spec/indexes; move the ADR-0016 `@decision-advisor` dispatch, the `.changeset` add and test pin updates to a coder-executor phase (or have PM dispatch them), and declare their paths there.

### Useful (no facet fails)

4. [useful|minor] cross_artifact_consistency — `chg-GH-396-contract.yaml#criteria[AC-01]` vs `#criteria[AC-06]`, `#decisions[DEC-01]`, `#facts[VFACT-10]` — **RFIND-04**
   Gap: AC-01 says "the committed product manifest holds only integrations.<kind>.host and integrations.<kind>.credential", while AC-06, DEC-01 and VFACT-10 keep committed `.jaiship/config.yaml` `provider.credentials` (zai/deepseek) and legacy `github.credential`/`jira.credential` accepted. Clarify AC-01 to name the legacy committed credential references as the explicit carve-out.
   Non-material reason: AC-06, DEC-01 and VFACT-10 already state the carve-out explicitly; it becomes material only if an acceptance test or implementer reads AC-01 alone and refuses committed `provider.credentials`, contradicting VFACT-10 and the repository's own `.jaiship/config.yaml`.
   Suggested remediation target: contract (criteria).
   Suggested fix: add "beside the unchanged committed provider.credentials and legacy github.credential/jira.credential" to AC-01.

## What reproduction established

- Ticket body and all five comments read bottom-up. The MODEL CHANGE comment (2026-11-23T22:20Z) withdraws project-local/no-override precedence and establishes host-only profiles/bindings, committed manifest integrations coordinates + credential role request, host binding -> product request -> default selection, declared product-key grammar at first use, and no clone identity as key. Vocabulary amendment maps project/project key/declared project key to product/product key. The contract's goal, criteria, decisions and proofs follow the newest comments (no project-local layer; host-only profiles; binding precedence; `profile-missing` pure token; ADR-0016 Proposed noting the ticket's ADR-0015 citation mismatch; six-section redistributable guide).
- VFACT-01 reproduced: `packages/core/src/config/catalog.ts:955-994` `PRODUCTION_CATALOG` has 20 top-level branches ending at `resources` with no `credentials`, `bindings` or `integrations`; `tests/structure/config-contract.test.ts:378-379` pins `catalogPaths(PRODUCTION_CATALOG).length` 162; `tests/fixtures/dispatch/operator/contract-baseline.ts:187` has `configurationKeyCount: 162`; `tests/acceptance/engine-owned-landing.acceptance.test.ts:885` expects 162; 162 also pinned in `doc/spec/features/feature-config-layer.md` (9, 89, 100, 250, 881) and `feature-adapter-reference-behavior.md:203` and `tests/checks/doc-conformance.test.ts` (15340, 18905-18906, 18931).
- VFACT-02 reproduced: `PRODUCTION_DEFAULTS` has `provider.credentials.zai` and `deepseek` and provider/github/jira defaults; `packages/core/src/config/schema.ts` compiles object/array/record/scalar with no union field kind.
- VFACT-04 reproduced: `packages/core/src/contracts/projects.ts:76-109` exports `DECLARED_PRODUCT_KEY_PATTERN = ^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$` and `isDeclaredProductKey` refusing length, charset, hyphen-position and reserved segments (unbound/projects); `parseCredentialSourceKey` is at `packages/core/src/provider/validate.ts:297`; `CREDENTIAL_FAILURE_REASONS` at `packages/core/src/contracts/credentials.ts:72-84` has ten members without `profile-missing`.
- VFACT-05 reproduced: `packages/adapters/src/credentials/allowlist.ts:103` declares `bindingSuppliedSlot: { slot: "host", active: false }` with `{ name: "--hostname", slot: "host" }`; `tests/behaviour/credential-strategies-command.test.ts:318` pins it; `scripts/checks/allowlist-tripwire.ts` snapshots the table and enumerates `integrations.<kind>.host` coordinates (`enumerateHostCoordinates`, lines 173, 276-288) without validating committed hosts or profile host slots.
- VFACT-06 reproduced: `packages/adapters/src/file/config-source.ts:230-231` skips repository-local `ci-disabled` under `CI=true` when `!enableProjectLocalConfig`; no credential placement refusal exists; `tests/behaviour/config-sources.test.ts:713,898` put `github.credential.sourceKey` (`CANARY_CREDENTIAL`) in repository-local fixtures.
- VFACT-07 reproduced: six docs exist; `feature-config-layer.md` states seven layers/162 keys/provider+tracker credential refs; `feature-adapter-ports.md:30,292,340` states one CredentialPort, four styles and ten failure reasons; `feature-projects.md:107-160` and `feature-project-groups.md:70-168` document clone identity and `products.local.yaml` product keys; `feature-vocabulary-conformance.md:29,52` states live product/clone vocabulary; no page mentions `credentials`/`bindings`/`integrations` branches, host bindings or selection precedence.
- VFACT-08 reproduced: `doc/00-index.md:87-104` Guides lists tracker-credential-provisioning and no credentials guide; `doc/documentation-handbook.md:284-330` folder guide has no credentials guide link; `scripts/checks/forbidden-literals.registry.json:85-92` lacks `doc/guides/credentials.md`; `doc/decisions/00-index.md:26-27` has ADR-0014 and ADR-0015 batch-landing-policy only; `doc/decisions/00-register.md:38` binds credential provisioning to ADR-0014 only. `doc/overview/ubiquitous-language.md:48` carries the `#the-delivery-vocabulary` anchor the contract names.
- VFACT-09 reproduced: `chg-GH-396-pm-notes.yaml` milestone is `M4: Jaiship-native delivery`; intake note records host-only layers, additive branches, selection order and boundaries.
- VFACT-10 reproduced: `.jaiship/config.yaml` declares `provider.credentials.zai` and `deepseek` literal source keys; command policy allows `[bun,test]`, `[bun,run,scripts/checks]`, `[pnpm,typecheck]`, `[pnpm,test]`, `[pnpm,check:boundaries]`, `[git,diff]` (and `.jaiship/config.yaml` verify tiers list full aggregate steps).
- Plan/support facts: all 19 test/citation command paths exist on base; `.changeset/config.json` fixed group is the five `@delivery-os/` packages with testkit excluded; `tests/structure/changeset-additivity.test.ts` expects five fixed-group packages at minor with testkit absent and a non-empty body; `packages/core/src/messages/registry.ts` step.done.v1 template and cap logic reproduced by reading; PH-01 is first in array/PH-id/dependsOn with `executor: acceptance-author`; `pnpm typecheck` includes `pnpm -r typecheck` plus `tests/types` and `tests/acceptance/tsconfig.verification-evidence.json` (the new acceptance carrier is not in that tsconfig).
- RFIND-02 rendered body computed with the repository's declared strings and wrap/trailer rules: action 1099 (trailing period dropped to 1098), evidence 86, trailers 93, separators 4 = 1281 > 1200.
- Not reproduced: no ticket-cited read-only behavior command beyond GitHub reads; `pnpm check`/bun test runs (command policy admits bun test, but suite execution is not a ticket fact and the existing lint/preflight runs are stated green); the acceptance base leg (writes state; file exists only after PH-01); no git operations were run.

## Decision routing

- RFIND-01, RFIND-02, RFIND-03, RFIND-04: `change`, recorded in the contract by `@contract-author` through the PM.
- No system/precedent decision requires a new record here: ADR-0016 (Proposed) is already a PH-04 deliverable and the ticket requires it to note the ADR-0015 citation mismatch.
- OQ-01, OQ-02, OQ-03 carry recorded defaults and need no pause; no human input is required at this gate.

## Next

The round closes with `jaiship review verdict GH-396 --reader pre-code-reader --round 1 --verdict fail` (3 material findings, verdict fail). State `pre_code_read`; the guard reads "no material finding stands, or the PM or the CEO decides past the ceiling"; the printed next command is `jaiship workflow next GH-396`.

On NOT_READY the PM reopens `contract` with `jaiship workflow reopen GH-396 contract --reason RFIND-01` (naming the blocking finding; RFIND-02 and RFIND-03 also block), `@contract-author` revises the contract, then `jaiship lint change GH-396`, `jaiship preflight GH-396`, and `jaiship review rounds allowed GH-396 --reader pre-code-reader --round 2` before round 2 starts.
