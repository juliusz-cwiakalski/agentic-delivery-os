---
id: chg-GH-418-test-plan
status: Proposed
created: 2026-12-03T00:00:00Z
last_updated: 2026-12-03T00:00:00Z
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os agent and command definitions, harness loading, generated Claude Code plugin, and the shell installer"
labels: [harness, agents, commands, refactor, installer, m4]
version_impact: minor
summary: "Prove that the V1-to-V2 definition migration preserves every declaration (invariant, static golden test, reference-host fixture), that no path consumer is left on a singular root, and that installer, plugin, configuration, and docs follow the new layout."
links:
  change_spec: ./chg-GH-418-spec.md
  implementation_plan: ./chg-GH-418-plan.yaml
  testing_strategy: ../../../../.ai/rules/testing-strategy.md
---

# Test Plan - M4-S47: Agent and command definitions move to the harness's current file format

## 1. Scope and Objectives

This plan protects one property: **no declared restriction is silently lost** when 25 agent and 20 command definitions move from `.opencode/agent/`+`.opencode/command/` and V1 frontmatter to `.opencode/agents/`+`.opencode/commands/` and wholly-V2 frontmatter (ruling C3, DEC-3). It does that with a three-way proof: a deterministic repository invariant that rejects any V1 frontmatter key, a CI-visible static test that recomputes every declaration from a committed pre-migration golden, and a reference-host fixture that resolves every agent through the harness's own loader and asserts the loaded effect equals the declaration.

The regression risk is concentrated where a whole-file format switch is quiet: an allowlist that stops restricting with only a log line (spec §2.2), a permission collapse (`image-generator`'s `write: true` + `edit: false`), an ordered deny-then-allow flattening (`ceo-assistant`), and a path consumer that silently scans an empty directory and passes. The installer is the adopter-facing edge and must delete nothing (NG-7).

**Delivery counts this plan asserts exactly**: 25 agents, 20 commands, 8 declaration-bearing agents, 13 commands carrying the background-delegation boolean (12 `true`, `bootstrap` `false`), 45 definition files scanned, 46 generated plugin files (25 agents + 20 skills + `.claude-plugin/plugin.json`), 25 `{env:...}` configuration references, 25 `claude.model` hints (11 `opus`, 12 `sonnet`, 2 `haiku`), 22 `mode: all` + 3 `mode: subagent` agents, the 5 packages in the changeset fixed group, the **`minor`** bump the delivered additivity invariant requires (spec v1.1), and the uninstaller's 25 + 20 product files removed by name (AC-24). Coverage is 24 ACs across 43 cases (spec v1.5).

### 1.1 In Scope

- Layout, identity, and frontmatter of the 45 definition files (F-1, F-2, F-3).
- Declaration preservation for the 8 declaration-bearing agents, recomputed rule-for-rule (F-4, F-5, DM-3, NFR-5).
- The new V1-frontmatter invariant, its aggregate-chain and CI wiring, and its mutation controls (F-6, DM-4).
- The reference-host fixture (pure comparator + isolated runner) and its CI-visible comparator mutation suite (F-7, F-8).
- The shell installer's plural sources, destinations, detection, help, copy-by-name, and no-deletion rule (F-9).
- The global uninstaller's plural, by-name removal and its prior-singular-copy handling (F-9, AC-24, DEC-12).
- Plugin regeneration and freshness, including the 1:1 invariant (F-10, NFR-8).
- The path sweep over scripts, package sources, checks, tests, fixtures, docs, and the four non-vacuity guards (F-11).
- Current-truth documentation reconciliation, the `toolsmith` body conversion, and body equivalence against the pre-migration bodies (F-12, F-14, AC-21).
- Unchanged configuration and binding, the changeset, and the gate battery (F-13, AC-18, AC-20).

### 1.2 Out of Scope & Known Gaps

- Native-V2 conversion of `.opencode/opencode.jsonc` (NG-5); it is asserted **byte-identical**, never converted.
- Restoring sampling as a model variant (NG-3, C2); the plan asserts absence, not equivalence of a restored value.
- `install status` definitions-revision reporting, binary install, and rollback — #415's (NG-4, AC-14).
- Deleting or migrating an adopter's global configuration directory, including the prior singular directories (NG-7).
- Command resolution through the harness: `opencode debug agents` exposes no command surface, so command `subagent` equivalence is proven by the static test only (spec §5.1.7).
- Running the live harness fixture in CI: CI carries no harness binary (OQ-1). See §7.3.
- Rewriting historical decision records or old change folders (NG-8); the path sweep excludes them by design.

## 2. References

- **Change Specification**: `doc/changes/2026-12/2026-12-02--GH-418--harness-current-file-format/chg-GH-418-spec.md` (AC-1..AC-24, §5.1, §16.1, §16.1.1, Appendix C, Appendix F).
- **Implementation Plan**: `./chg-GH-418-plan.yaml` — authored in phase 4 (`delivery_planning`); this test plan names the phases it depends on but does not restate them.
- **PM notes**: `./chg-GH-418-pm-notes.yaml` (rulings C1, C2, C3; doc-risk register; changeset obligation).
- **Testing strategy**: `.ai/rules/testing-strategy.md` (layers, module→suite mapping, invariant-test authoring rules).
- **Decision log in the spec**: DEC-1..DEC-12 — installer split, sampling drop, C3 restatement, `image-generator` collapse, golden oracle, closed key set, configuration out of scope, move-not-copy, `claude:` retention, `toolsmith` conversion, **DEC-11** (the fixture is anchored to the golden's `expectedRules`), and **DEC-12** (the uninstaller's prior-singular-copy handling).
- **Current-truth pages under test**: `doc/spec/features/feature-agents-and-commands.md`, `feature-claude-plugin-generation.md`, `feature-install-lifecycle.md`, `feature-local-code-review.md`, `feature-remote-code-review.md`, `feature-bootstrapper.md`, `feature-decision-making.md`, `feature-delivery-lifecycle.md`, `feature-external-researcher.md`, `feature-cli-entrypoint.md`, plus the §16.1.1 root and guide rows.
- **Existing suites this plan extends**: `tests/checks/{ci-checks,ci-wiring,license-ci-binding,privacy-ci-wiring,id-prefix-register-binding,prompt-conformance,prompt-conformance-mutants,vocabulary-prose,changeset-classification,changeset-lifecycle-guidance,agent-role-conformance,changeset-precheck}.test.ts`, `tests/gate/changeset-precheck-wiring.test.ts`, `tests/structure/{ci-topology-pin,harness-seat-binding-roster,harness-seat-binding-config,changeset-additivity}.test.ts`, `tests/behaviour/seat-binding-admission.test.ts`, `scripts/.tests/test-{install,add-header-location,build-claude-plugin}.sh`.
- **Release invariant that fixes the changeset bump**: `tests/structure/changeset-additivity.test.ts` (`TC-SYNC-011`) — every added changeset declares the five fixed-group packages at `minor` and `patch` fails with `changeset.bump.not-minor`. The change's changeset is therefore `minor` (spec v1.1), not `patch`; this is no longer an open question.
- **Aggregate-pin surface this plan treats as one object**: the three exact chain-string copies (`tests/checks/{ci-checks,license-ci-binding,privacy-ci-wiring}.test.ts`), the cross-suite equality loop (`tests/gate/changeset-precheck-wiring.test.ts`), the membership/adjacency assertions (`tests/checks/id-prefix-register-binding.test.ts`, `tests/checks/ci-wiring.test.ts`), the step-count pins (`tests/gate/gate-wiring-invariants.test.ts`, `tests/gate/changeset-precheck-wiring.test.ts`), and the formula/index pins (`tests/checks/milestone-gate.test.ts`).
- **Workflow-topology pin**: `tests/fixtures/pins/workflow-topology.json` pins the workflow file set, per-file job sets, triggers, and the check-name inventories of only `tests/checks/ci-checks.test.ts` and `tests/checks/conformance-workflow.test.ts`. It has no slot for a new suite and needs no edit unless the job set changes — this change adds a step to an existing job, so the job set does not change.

## 3. Coverage Overview

### 3.1 Functional Coverage (F-#, AC-#)

| AC | Requirement (condensed) | TC(s) | Status |
|---|---|---|---|
| AC-1 | 25 agents under `agents/`, 20 commands under `commands/`, singular dirs gone, basenames unchanged | TC-GH418-001 | Covered (CI) |
| AC-2 | No V1 key and no mixed-format marker; applied agents keep `description`, `mode`, `claude`, `steps: 150` | TC-GH418-002 | Covered (CI) |
| AC-3 | The 13 background-delegation commands keep the same boolean (12 `true`, `bootstrap` `false`); `agent`/`description` unchanged | TC-GH418-003 | Covered (CI) |
| AC-4 | The 8 declaration-bearing agents recompute from the golden and equal the file | TC-GH418-005, TC-GH418-008 | Covered (CI) |
| AC-5 | `ceo-assistant`: tools rules before flattened permission rules; `subagent *` deny before the `external-researcher` allow; secret denies before `*.env.example`; five tool denials | TC-GH418-006 | Covered (CI) |
| AC-6 | `image-generator` collapses to `edit deny`, not widened | TC-GH418-007 | Covered (CI) |
| AC-7 | Sampling fields and commented siblings absent, no `request`, `steps` retained, inert equivalence stated | TC-GH418-004 | Covered (CI) |
| AC-8 | Invariant: exits 1 naming file/line/key; delivered tree exits 0; deterministic; absent/empty root and singular dir fail; mutation asserts exactly the injected findings | TC-GH418-010, TC-GH418-011, TC-GH418-012, TC-GH418-013 | Covered (CI) |
| AC-9 | Invariant invoked once in the aggregate chain and as its own CI step, no bypass; the whole pin surface (chain strings, step counts, formula/indices, wiring) updated and green | TC-GH418-014, TC-GH418-015, TC-GH418-041, TC-GH418-042 | Covered (CI) |
| AC-10 | All 25 agents resolve; mode/hidden/steps/system match; the 4-rule prefix and 2-rule tail equal the control block; for N>0 the block between them equals the golden's `expectedRules` after `~` normalization; for N=0 the whole array equals the control | TC-GH418-017 | Covered (reference host) |
| AC-11 | A golden-anchored mutation (`--mutate`) exits 1 naming agent+rule; a V1-`tools`+V2-key file is read as V2 and fails on the declared block; a singular `permission:` array is dropped and fails on the missing roster agent; missing harness exits 2 unless `--allow-skip`; infrastructure failure and a non-matching `--mutate` target exit 3; never success on mismatch | TC-GH418-018 | Covered (reference host) |
| AC-12 | Static test recomputes every declaration, fails by name on removed rule or removed/extra golden entry, sentinels non-vacuous | TC-GH418-005, TC-GH418-009 | Covered (CI) |
| AC-13 | Installer plural sources/destinations, copy by name, plural detection, global-only help, no removal outside copied names | TC-GH418-023, TC-GH418-024, TC-GH418-025, TC-GH418-026 | Covered (bash suite) |
| AC-14 | No `install status` revision behaviour claimed; outstanding clause recorded with #415 | TC-GH418-027 | Covered (inspection) |
| AC-15 | Plugin regenerates 46 files (25 agents + 20 skills + manifest) with new source headers; second build byte-identical; freshness green; 1:1 holds | TC-GH418-028, TC-GH418-029 | Covered (bash + CI) |
| AC-16 | No consumer **reads** a singular root; the only permitted carriers are the invariant and its test (detectors), the uninstaller pair (by-name removal targets of product files), and `scripts/.tests/test-install.sh` (singular-layout fixtures: the mock source the detection refuses and the prior singular destination entry that survives); prompt conformance visits all 45 definition files; vocabulary plural; seat binding 25; CLI roster plural with its empty-source behaviour kept; absent/empty scan root fails | TC-GH418-030, TC-GH418-031, TC-GH418-032, TC-GH418-033, TC-GH418-034 | Covered (CI + inspection) |
| AC-17 | Every §16.1.1 page has no stale phrase and its required phrases; layout, invariant, fixture, sampling, installer split, #415 stated | TC-GH418-035 | Covered (inspection) |
| AC-18 | `opencode.jsonc` byte-identical, 25 env refs, 25 claude hints, no variant, window unchanged | TC-GH418-038 | Covered (structure + inspection) |
| AC-19 | `toolsmith` examples use `permissions`, `subagent`, plural paths, no sampling/`maxSteps`; no body text names the `subtask` field | TC-GH418-036 | Covered (CI) |
| AC-20 | One **`minor`** changeset for the five packages before the first gate (spec v1.1); pre-check passes; `pnpm check` + CI green | TC-GH418-039, TC-GH418-040 | Covered (CI) |
| AC-21 | 42/45 bodies identical to pre-migration; three exceptions — `toolsmith` examples, `bootstrap`'s sentence, `ceo.md`'s two protected-path literals — plus the `source` link (frontmatter) | TC-GH418-037 | Covered (inspection, one-time) |
| AC-22 | Pure comparator (no I/O/harness), documented runner contract (control block, `--mutate`, 0/1/2/3), comparator test proves **six named failures + one passing corner** with `effect` vocabulary, subdirectory not required by topology/chain, offline | TC-GH418-019, TC-GH418-020, TC-GH418-021, TC-GH418-022 | Covered (CI) |
| AC-23 | Labels are repository-check labels only; no `definition.*` row or identity in `error-table.ts`; no result-contract change | TC-GH418-016 | Covered (inspection) |
| AC-24 | Global uninstall removes the product's 25 agent and 20 command files by name from `agents/` and `commands/` and, if present, the prior singular directories; non-product files untouched; no `install status` claim | TC-GH418-043 | Covered (bash suite) |

**Coverage: 24 of 24 ACs (100%) across 43 cases.** No AC is TODO.

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

`API-#` and `EVT-#` are **N/A**: the spec adds no HTTP surface and no event (spec §8.1, §8.2).

| Element | Contract under test | TC(s) |
|---|---|---|
| DM-1 Agent definition file | V2 frontmatter keys + body under one `.opencode/agents/*.md` file per agent; 25 files | TC-GH418-001, TC-GH418-002, TC-GH418-017 |
| DM-2 Command definition file | V2 frontmatter + template under one `.opencode/commands/*.md` file per command; 20 files | TC-GH418-003 |
| DM-3 Pre-migration declaration golden | Committed per-agent V1 `mode`/`tools`/`permission` + expected ordered V2 rules; its `expectedRules` is the fixture's declaration source (DEC-11) | TC-GH418-005, TC-GH418-008, TC-GH418-009, TC-GH418-017 |
| DM-4 V1-key set | Closed, file-class specific; the invariant's input | TC-GH418-013 |
| DM-5 Reference-host resolution evidence | Filtered 25-agent artifact with harness version, date, command | TC-GH418-017 |
| Harness discovery (external) | Plural roots discovered, IDs derived from basenames, singular still discovered for adopters | TC-GH418-001, TC-GH418-017 |
| Harness `debug agents` (external) | Read-only JSON: `id`, `mode`, `hidden`, `steps`, `system`, `permissions` | TC-GH418-017, TC-GH418-019 |
| Harness frontmatter schema (external) | V1 fields deprecated and ignored per file when a V2 field is present — the failure the change prevents | TC-GH418-011, TC-GH418-017 |

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Threshold | How it is verified | TC(s) |
|---|---|---|---|
| NFR-1 | Two runs produce identical findings, sorted by path/line/key | Byte-compare two runs over the same tree | TC-GH418-010 |
| NFR-2 | Invariant ≤ 5 s, no network, no harness binary | Timed run recorded; source scan for network/child-process imports | TC-GH418-010 |
| NFR-3 | 25/25 agents and 20/20 commands scanned; absent/empty root fails | Green run count = 45; layout mutation arms | TC-GH418-010, TC-GH418-012, TC-GH418-001 |
| NFR-4 | 25 identities/modes, 20 command names/agents, bodies unchanged except stated | Inventory + golden + body-hash diff | TC-GH418-001, TC-GH418-003, TC-GH418-037 |
| NFR-5 | Recompute equals declaration; zero broadenings | Ordered array equality + sentinels | TC-GH418-005, TC-GH418-008, TC-GH418-009 |
| NFR-6 | Fixture ≤ 120 s; mismatch exits 1; missing binary exits 2; infrastructure failure exits 3 | Timed live run; exit-contract arms | TC-GH418-017, TC-GH418-018 |
| NFR-7 | Static + comparator tests ≤ 5 s, offline, under `bun test` | Timed run in the battery table; import-surface scan | TC-GH418-009, TC-GH418-019, TC-GH418-022 |
| NFR-8 | Rebuild byte-identical; freshness gate green | Second build + CI job | TC-GH418-028, TC-GH418-029 |
| NFR-9 | Second install reports zero updates and changes zero bytes; nothing removed | Counter assertions + byte compare + negative control | TC-GH418-023, TC-GH418-026 |
| NFR-10 | `HARNESS_SUPPORTED_VERSION_WINDOW` = `2.3` + `2.2` | Byte-identical diff + value grep | TC-GH418-038 |
| NFR-11 | Uninstaller removes exactly the product's 25 + 20 files by name from both layouts, no non-product entry, suite green | Before/after listings and the suite | TC-GH418-043 |

### 3.4 Delivery-Order Dependencies

The migration's oracles are only meaningful if captured in the right order. Each ordering below is proved by a named case, not assumed.

| Ordering | Why it is load-bearing | Proving case |
|---|---|---|
| Golden captured **before** the move | A post-move capture is empty: after the move no file carries `tools`/`permission`, so a golden built then could not contain the V1 maps and would pass vacuously | TC-GH418-005 — the golden carries `capturedFrom` = the base commit and a non-empty `tools` map for each of the 8 agents; TC-GH418-009's non-vacuity arm fails if the maps are empty |
| Body-hash manifest captured **before** the move | The manifest is the pre-migration oracle for AC-21; it is read from the base commit, so the base sha must be reachable and recorded | TC-GH418-037 — every hash is recomputed from `git show "$BASE:$path"`, and the manifest's `commit` field must equal the recorded base |
| Invariant wired **before** the pins are re-pinned | A top-level `scripts/checks/*.ts` file that no chain or CI job invokes fails `ci-topology.ts`; the ordering makes that failure visible rather than latent | TC-GH418-015 — the "not invoked" arm fails by name for an unwired top-level check |
| Fixture run **after** the move and the conversion | The runner copies `.opencode/agents`; before the move the directory is absent, and before conversion the declaration tail differs | TC-GH418-017 (roster count 25 must come from the copied plural root) and TC-GH418-012 (absent root is a finding, so a pre-move run cannot silently pass) |
| Plugin regenerated **after** the source move | The generator reads the plural roots; a pre-move or stale regeneration is detected as a freshness diff | TC-GH418-028 (`test_committed_plugin_matches_fresh_build`) and TC-GH418-029 (CI freshness job) |
| docs reconciled in **phase 7** | Docs are the next author's source and depend on the final field names, invariant name, and #415 split | TC-GH418-035, sequenced by the phase-7 boundary recorded in pm-notes |
| Changeset added **before** the first gate run | The pre-check refuses a battery run with no changeset (exit 1, no test spawned); the added changeset is `minor`, as the delivered additivity invariant requires | TC-GH418-039 — the ordered first-gate evidence, the pre-check verdict, and the additivity verdict |

### 3.5 Exit / Acceptance Table

| AC | Verifying TC(s) | Layer | Status |
|---|---|---|---|
| AC-1 | TC-GH418-001 | structure | Pass |
| AC-2 | TC-GH418-002 | structure | Pass |
| AC-3 | TC-GH418-003 | structure | Pass |
| AC-4 | TC-GH418-005, TC-GH418-008 | structure, unit | Pass |
| AC-5 | TC-GH418-006 | structure | Pass |
| AC-6 | TC-GH418-007 | structure | Pass |
| AC-7 | TC-GH418-004 | structure | Pass |
| AC-8 | TC-GH418-010, TC-GH418-011, TC-GH418-012, TC-GH418-013 | structure, unit | Pass |
| AC-9 | TC-GH418-014, TC-GH418-015, TC-GH418-041, TC-GH418-042 | structure, integration | Pass |
| AC-10 | TC-GH418-017 | reference host | Pass |
| AC-11 | TC-GH418-018 | reference host | Pass |
| AC-12 | TC-GH418-005, TC-GH418-009 | structure | Pass |
| AC-13 | TC-GH418-023, TC-GH418-024, TC-GH418-025, TC-GH418-026 | bash | Pass |
| AC-14 | TC-GH418-027 | inspection | Pass |
| AC-15 | TC-GH418-028, TC-GH418-029 | bash, integration | Pass (local half; CI freshness is post-merge evidence) |
| AC-16 | TC-GH418-030, TC-GH418-031, TC-GH418-032, TC-GH418-033, TC-GH418-034 | structure, inspection | Pass |
| AC-17 | TC-GH418-035 | inspection | Pass |
| AC-18 | TC-GH418-038 | structure, inspection | Pass |
| AC-19 | TC-GH418-036 | structure | Pass |
| AC-20 | TC-GH418-039, TC-GH418-040 | integration | Pass (aggregate; CI run is post-merge evidence) |
| AC-21 | TC-GH418-037 | inspection | Pass |
| AC-22 | TC-GH418-019, TC-GH418-020, TC-GH418-021, TC-GH418-022 | unit, structure | Pass |
| AC-23 | TC-GH418-016 | inspection | Pass |
| AC-24 | TC-GH418-043 | bash | Pass |

A change is acceptable only when every row reads `Pass`, or a row is explicitly waived with its follow-up recorded (testing-strategy §Fallback rules).

## 4. Test Types and Layers

| Layer | Framework / runner | Root | Used for |
|---|---|---|---|
| Unit | `bun:test` | `tests/checks/**`, exported pure functions | The comparator, the permission recompute, the closed key set |
| Structure | `bun:test` | `tests/checks/**`, `tests/structure/**` | Delivered-tree invariants: inventory, frontmatter, wire pins, roster |
| Integration | `bun:test` over real scripts/workflows | `tests/checks/**`, `tests/gate/**`, `.github/workflows/ci.yml` | Chain strings, CI steps, plugin freshness |
| Bash | Embedded `run_test` harness | `scripts/.tests/test-*.sh` | Installer, header script, plugin generator |
| Reference host | `bun run scripts/checks/agent-resolution/fixture.ts` | `scripts/checks/agent-resolution/` | Live harness resolution against a scratch project |
| Inspection | Shell `grep`/`git diff`/`git show` | Repository tree + change folder | AC-14, AC-16 sweep, AC-17, AC-21, AC-23 |

Type mapping used in §5.2: `Unit` and `Contract` for structure/unit suites, `Integration` for wiring, `E2E` for the reference-host live run, `Manual` for inspection-only cases, `Performance` for the timed bounds.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Scenario type | Layer | Priority | AC |
|---|---|---|---|---|---|
| TC-GH418-001 | Definitions live under the plural roots with unchanged basenames | Happy Path | structure | High | AC-1 |
| TC-GH418-002 | Every delivered definition is wholly V2 and keeps its applied fields | Happy Path | structure | High | AC-2 |
| TC-GH418-003 | Command inventory and background-delegation booleans preserved | Happy Path | structure | High | AC-3 |
| TC-GH418-004 | Sampling fields absent, `steps` retained, no `request` introduced | Regression | structure | High | AC-7 |
| TC-GH418-005 | Golden recompute equals each delivered `permissions` sequence | Happy Path | structure | Critical | AC-4, AC-12 |
| TC-GH418-006 | `ceo-assistant` ordered flattening preserves every deny and allow | Corner Case | structure | Critical | AC-5 |
| TC-GH418-007 | `image-generator` collapses to `edit deny` and is not widened | Corner Case | structure | Critical | AC-6 |
| TC-GH418-008 | Mapping unit arms: renames and collapse-by-last-declared-effect | Unit | unit | Critical | AC-4 |
| TC-GH418-009 | Declaration test fails by name on removed rule, golden drift, or empty sentinels | Negative | structure | Critical | AC-12 |
| TC-GH418-010 | Invariant green, deterministic, and 45-file non-vacuous on the delivered tree | Happy Path | structure | Critical | AC-8 |
| TC-GH418-011 | One injected agent key and one command key produce exactly two findings | Negative | structure | Critical | AC-8 |
| TC-GH418-012 | Absent root, empty root, and legacy singular directory each fail | Negative | structure | Critical | AC-8 |
| TC-GH418-013 | The V1 key set is closed and file-class specific | Unit | unit | High | AC-8 |
| TC-GH418-014 | Aggregate chain and CI `ts-invariants` step are pinned with no bypass | Regression | structure | Critical | AC-9 |
| TC-GH418-015 | CI topology fails an unwired top-level check and exempts the fixture subdirectory | Negative | structure | High | AC-9, AC-22 |
| TC-GH418-016 | Check labels stay out of the product error register | Manual | inspection | High | AC-23 |
| TC-GH418-017 | The live fixture resolves every custom agent against a control block | Happy Path | reference-host | Critical | AC-10 |
| TC-GH418-018 | Golden-anchored mutation and the four-way exit contract | Negative | reference-host | Critical | AC-11 |
| TC-GH418-019 | Comparator proof: six named failures and one passing corner, offline | Negative | unit | Critical | AC-22 |
| TC-GH418-020 | The passing corner: N=0 equals the control block | Corner Case | unit | Critical | AC-22 |
| TC-GH418-021 | The removed-rule arm fails by agent and rule on a short declared block | Corner Case | unit | Critical | AC-22 |
| TC-GH418-022 | The comparator is pure and the subdirectory stays outside the gates | Structure | structure | High | AC-22 |
| TC-GH418-023 | Installer writes the plural destinations, copies by name, and is idempotent | Happy Path | bash | Critical | AC-13 |
| TC-GH418-024 | Repository detection probes the plural source roots | Happy Path | bash | High | AC-13 |
| TC-GH418-025 | Help text names the plural global destinations and claims no local one | Happy Path | bash | Medium | AC-13 |
| TC-GH418-026 | Installer deletes nothing: unrelated and prior singular entries survive | Negative | bash | Critical | AC-13 |
| TC-GH418-027 | The #415 revision clause is recorded outstanding and never claimed | Manual | inspection | High | AC-14 |
| TC-GH418-028 | Plugin rebuild: 25 agents, 20 skills, manifest, new headers, byte-identical second build | Happy Path | bash | High | AC-15 |
| TC-GH418-029 | The plugin freshness gate and the 1:1 invariant are green | Regression | integration | High | AC-15 |
| TC-GH418-030 | Prompt conformance visits all 45 definition files and fails an empty root | Regression | structure | Critical | AC-16 |
| TC-GH418-031 | Vocabulary conformance governs the plural roots and fails an absent root | Regression | structure | High | AC-16 |
| TC-GH418-032 | Seat binding sees 25 checkout identities and fails an empty directory | Regression | structure | High | AC-16 |
| TC-GH418-033 | The CLI checkout roster reads `.opencode/agents` and sees 25 | Regression | structure | High | AC-16 |
| TC-GH418-034 | No in-repository consumer still reads a singular root | Manual | inspection | Critical | AC-16 |
| TC-GH418-035 | Every §16.1.1 page is free of stale phrases and carries its required ones | Manual | inspection | Critical | AC-17 |
| TC-GH418-036 | `toolsmith` teaches only the current authoring format | Regression | structure | High | AC-19 |
| TC-GH418-037 | 42 of 45 bodies equal their pre-migration bodies; three exceptions | Regression | inspection | Critical | AC-21 |
| TC-GH418-038 | Configuration and binding are byte-unchanged | Regression | structure | Critical | AC-18 |
| TC-GH418-039 | One changeset for the five fixed packages precedes the first gate | Happy Path | integration | High | AC-20 |
| TC-GH418-040 | The aggregate battery and the CI job set are green | Happy Path | integration | Critical | AC-20 |
| TC-GH418-041 | The aggregate step-count pins move together | Regression | integration | Critical | AC-9 |
| TC-GH418-042 | The milestone-gate formula and indices are re-pinned | Regression | structure | High | AC-9 |
| TC-GH418-043 | The global uninstall removes the product's definitions by name | Happy Path | bash | Critical | AC-24 |

### 5.2 Scenario Details

#### TC-GH418-001 - Definitions live under the plural roots with unchanged basenames

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-1, F-1, NFR-3, DM-1, DM-2
**Test Type(s)**: Unit (structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/v1-frontmatter.test.ts` (delivered-tree arms); fixture `tests/fixtures/agent-permissions/roster.json`
**Tags**: @backend, @structure

**Preconditions**:
- The move has landed; the golden roster is committed.

**Steps**:
1. Enumerate `.opencode/agents/*.md` and `.opencode/commands/*.md`.
2. Compare the agent basename set to the golden's 25 names and the command basename set to the golden's 20 command names.
3. Assert `.opencode/agent` and `.opencode/command` do not exist.

**Expected Outcome**:
- 25 agent files and 20 command files, basenames exactly the golden sets (so path-derived IDs are unchanged and no file sets `name`).
- Both singular directories absent (`existsSync` false for each).
- A `.md` file added or removed under either root fails by name.

**Oracle**: Directory listing equals the committed name sets; `existsSync` is the layout oracle.
**Evidence**: Test result with the two counts and both absence assertions; command `bun test tests/checks/v1-frontmatter.test.ts`.

#### TC-GH418-002 - Every delivered definition is wholly V2 and keeps its applied fields

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-2, F-2, F-3, DM-1, DM-4
**Test Type(s)**: Unit (structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/v1-frontmatter.test.ts`
**Tags**: @backend, @structure

**Preconditions**:
- TC-GH418-001 green (the roots and counts are correct).

**Steps**:
1. Parse the frontmatter of all 45 files.
2. Assert no top-level key belongs to the closed V1 set for its file class (agents: 12 keys; commands: `subtask`, `variant`).
3. Assert agents still carry `description`, `mode`, and the `claude` block, and `ceo-assistant` carries `steps: 150`.
4. Assert this delivery introduces no `request`, `system`, or `disabled` key (a delivered-tree assertion; only `permissions` is introduced by the migration).

**Expected Outcome**:
- Zero V1 keys; zero mixed-format markers.
- 25 `claude` blocks; 25 `mode` values (22 `all`, 3 `subagent`); one `steps: 150`.
- A file mixing a V2 key with a V1 key fails by path and key.

**Oracle**: Closed key set from spec Appendix B; the `steps` value from the delivered `ceo-assistant`.
**Evidence**: Per-file parse summary (45 parsed, 0 findings) and the four field-count assertions.

#### TC-GH418-003 - Command inventory and background-delegation booleans preserved

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-3, F-3, NFR-4, DM-2
**Test Type(s)**: Unit (structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/v1-frontmatter.test.ts`
**Tags**: @backend, @structure

**Preconditions**:
- Golden carries the command section (name, `agent`, `subagent` boolean).

**Steps**:
1. Read the 20 command frontmatters.
2. Assert 13 carry `subagent`: 12 `true`, and `bootstrap` `false`.
3. Assert 19 carry `agent` and `plan-change` carries none; assert `agent` values equal the golden.
4. Assert `description` values equal the golden and no command carries `subtask` or `variant`.

**Expected Outcome**:
- Exactly 13 `subagent` keys with the 12/1 split; exactly 19 `agent` keys.
- `plan-change` has no `agent`; every `agent` value unchanged.

**Oracle**: The golden's command section, captured before the move.
**Evidence**: Test result naming any command whose boolean or `agent` value differs.

#### TC-GH418-004 - Sampling fields absent, `steps` retained, no `request` introduced

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-7, F-5, NFR-5, DEC-2
**Test Type(s)**: Unit (structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/agent-declaration-surface.test.ts`
**Tags**: @backend, @structure

**Preconditions**:
- None beyond the delivered tree.

**Steps**:
1. Scan all 25 agent files for `temperature`, `top_p`, `reasoningEffort`, `textVerbosity`, `effort`, and any commented variant of them.
2. Assert the four previously sampling agents (`reviewer`, `readiness-reviewer`, `review-feedback-applier`, `toolsmith`) carry none.
3. Assert no agent introduces a `request` block and `ceo-assistant` still declares `steps: 150`.
4. Confirm by review that the inert-equivalence sentence is stated in spec §5.1.5 and, via TC-GH418-035, on the reconciled page (prose is a review input, not a suite assertion).

**Expected Outcome**:
- Zero sampling keys, including comments, across all 25 files.
- `request` absent everywhere; `steps` retained where delivered.

**Oracle**: Spec §5.1.5 and DEC-2; the closed sampling key list.
**Evidence**: Key scan result (0 hits) and the `steps` assertion.

#### TC-GH418-005 - Golden recompute equals each delivered `permissions` sequence

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-4, AC-12, F-4, NFR-5, DM-3, DEC-5
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/agent-declaration-surface.test.ts`
**Tags**: @backend, @security, @structure

**Preconditions**:
- `tests/fixtures/agent-permissions/roster.json` was captured from the base commit **before** the move.

**Steps**:
1. For each of the 8 declaration-bearing agents, take the golden's ordered V1 `tools` map, then its `permission` map.
2. Recompute the expected ordered V2 rules with the §5.1.4 mapping (order preserved; `bash`→`shell`; `task`→`subagent`; `write`/`patch`→`edit`; collapse by last declared effect at the first declared position).
3. Assert the golden's own `expectedRules` equals that recompute element by element — the field is gated in CI, so a wrong order or a flipped non-sentinel effect cannot ride in the fixture.
4. Compare the recompute element-by-element with the file's `permissions` array; compare the file `mode` with the golden mode for all 25.
5. Assert `capturedFrom` equals the recorded base commit and that each of the 8 entries has a non-empty `tools` map.

**Expected Outcome**:
- All 8 recomputed sequences equal the golden's `expectedRules` **and** the file sequences exactly, in order; 25 modes equal.
- Zero broadenings: no expected `deny` resolves to `allow`.
- A golden `expectedRules` entry that disagrees with its own `tools`/`permission` fails by agent and rule index.

**Oracle**: The §5.1.4 recompute of the golden's own V1 maps — never the file's own rules, and never the golden's declared field trusted on its own.
**Evidence**: Per-agent equality result (golden field ↔ recompute ↔ file); the `capturedFrom` assertion proving a pre-move capture.

#### TC-GH418-006 - `ceo-assistant` ordered flattening preserves every deny and allow

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-5, F-4, DM-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/agent-declaration-surface.test.ts`
**Tags**: @backend, @security

**Preconditions**:
- `ceo-assistant` converted with `steps: 150`.

**Steps**:
1. Read the delivered `permissions` sequence.
2. Assert the 5 `tools`-derived denies (`webfetch`, `websearch`, `web-search*`, `web_search*`, `question`) all precede the first `permission`-derived rule.
3. Assert `subagent *` deny precedes `subagent external-researcher` allow.
4. Assert, in each of `read` and `edit`, every secret-file deny precedes the `*.env.example` allow.
5. Assert the four `bash` denies (`sudo *`, `doas *`, `su *`, `pkexec *`) are present and the secret-pattern list is byte-preserved.

**Expected Outcome**:
- Ordered-subsequence assertions hold for all four orderings.
- Any reordering that would let a secret read through (`*.env.example` allow before a deny) fails by rule index.

**Oracle**: The golden's flattened order (tools rules then permission map order).
**Evidence**: The delivered sequence with indices, plus the four ordered assertions.

#### TC-GH418-007 - `image-generator` collapses to `edit deny` and is not widened

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-6, F-4, DEC-4, RSK-7
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/agent-declaration-surface.test.ts`
**Tags**: @backend, @security

**Preconditions**:
- The golden records `write: true` + `edit: false` for `image-generator`.

**Steps**:
1. Recompute `image-generator`'s rules from the golden; locate the `edit` rule.
2. Assert its effect is `deny` and that it appears once, at the first declared position of the collapsed action.
3. Assert the file's `edit` rule is `deny` (not `allow`).
4. Confirm DEC-4 states the collapse rule and the observed evidence date.

**Expected Outcome**:
- One `edit` rule with `effect: deny`.
- A widened `allow` fails by agent and rule; the golden acts as the security surface RSK-7 names.

**Oracle**: The harness-resolved V1 effect recorded in DEC-4.
**Evidence**: The delivered `edit` rule plus the DEC-4 citation.

#### TC-GH418-008 - Mapping unit arms: renames and collapse-by-last-declared-effect

**Scenario Type**: Unit
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-4, F-4, NFR-5
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/agent-declaration-surface.test.ts` (exported `recompute` helper)
**Tags**: @backend, @unit

**Preconditions**:
- `recompute` is exported and has no I/O.

**Steps**:
1. `bash` → `shell`, `task` → `subagent`, `write` → `edit`, `patch` → `edit`.
2. Two keys collapsing to one action with the same effect → one rule at the first position.
3. Two keys collapsing to one action with different effects → one rule at the first position carrying the **last declared** effect.
4. A `permission.<action>.<resource>` entry keeps its action name, resource, and effect.

**Expected Outcome**:
- Each arm returns the exact expected array; reordering the input changes the result only as the rule states.
- An implementation that emits two `edit` rules, or the first effect instead of the last, fails by arm name.

**Oracle**: The §5.1.4 mapping table, arm by arm.
**Evidence**: Table-driven unit result with one named arm per row.

#### TC-GH418-009 - Declaration test fails by name on removed rule, golden drift, or empty sentinels

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-12, F-8, NFR-7, DM-3
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/agent-declaration-surface.test.ts` (mutation arms over a temporary copy)
**Tags**: @backend, @security, @negative

**Preconditions**:
- `validate(root)` is exported and takes a root, so a copied tree can be mutated.

**Steps**:
1. Copy `.opencode/agents` and the golden into a temp root; remove `webfetch deny` from `reviewer`; assert failure names `reviewer` and the missing rule.
2. Delete one golden entry; assert failure names the agent file with no golden entry.
3. Add a golden entry for a nonexistent agent; assert failure names the extra entry.
4. Remove a sentinel rule from each of the six sentinel agents in turn; assert the non-vacuity arm fails by sentinel name.
5. Assert the delivered tree passes with ≥8 declaration-bearing entries and the six sentinels present.

**Expected Outcome**:
- Each mutation produces exactly one named finding (agent + rule or entry), never a generic count.
- The sentinel floor (`edit allow` reviewers, `edit deny` for `image-generator` and `external-researcher`, `subagent external-researcher allow`, `github* allow`, `skill allow`) is asserted positively.

**Oracle**: The exported validator's findings; the spec's sentinel list in §5.1.8.
**Evidence**: Five named-failure assertions plus the green delivered-tree run; `bun test tests/checks/agent-declaration-surface.test.ts`.

#### TC-GH418-010 - Invariant green, deterministic, and 45-file non-vacuous on the delivered tree

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-8, F-6, NFR-1, NFR-2, NFR-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/v1-frontmatter.test.ts`; check `scripts/checks/v1-frontmatter.ts`
**Tags**: @backend, @gate

**Preconditions**:
- The invariant exists at the top level of `scripts/checks/`.

**Steps**:
1. Run `bun run scripts/checks/v1-frontmatter.ts` in the repository; assert exit 0.
2. Assert the one-line clean summary names 45 scanned files.
3. Run it twice; byte-compare stderr and stdout.
4. Time the run and scan its source for network and child-process imports.

**Expected Outcome**:
- Exit 0, one clean line naming 45 files.
- Two runs byte-identical; ≤ 5 s; no `node:http`/`fetch`/`node:child_process`.

**Oracle**: Exit code, the 45 count, and byte equality across runs.
**Evidence**: Two captured outputs and the recorded duration in the execution log (§10).

#### TC-GH418-011 - One injected agent key and one command key produce exactly two findings

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-8, F-6, NFR-1
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/v1-frontmatter.test.ts`
**Tags**: @backend, @negative, @gate

**Preconditions**:
- A temp tree copies `.opencode/agents` and `.opencode/commands`.

**Steps**:
1. Inject `tools:` into one agent file (line-known) and `subtask: true` into one command file.
2. Run the check against the temp root.
3. Assert exactly two findings, sorted by path then line then key, with the `definition.frontmatter.v1-key` label, the exact `definition.frontmatter.v1-key: PATH:LINE: KEY is a V1 frontmatter key; convert the file wholly to V2` shape (concrete file, line, and key), the final `v1-frontmatter: 2 violation(s)` line, and exit 1.

**Expected Outcome**:
- Exactly the two injected findings — no extra finding from the copied tree.
- The delivered tree remains green (TC-GH418-010).

**Oracle**: Exact finding set and message template from spec §5.1.6.
**Evidence**: Captured stderr with both lines and the final count.

#### TC-GH418-012 - Absent root, empty root, and legacy singular directory each fail

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-8, F-6, F-11, NFR-3, RSK-8
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/v1-frontmatter.test.ts`
**Tags**: @backend, @negative, @gate

**Preconditions**:
- Three temp roots: one without `.opencode/agents`, one with an empty `.opencode/agents`, one with a legacy `.opencode/agent`.

**Steps**:
1. Run the check in each temp root.
2. Assert each exits 1 with the `definition.layout` label naming the offending root.
3. Assert an absent or empty `.opencode/commands` behaves identically.

**Expected Outcome**:
- All six arms fail; none passes vacuously.
- A legacy singular directory beside a valid plural tree still fails.

**Oracle**: The `definition.layout` finding and exit 1.
**Evidence**: Six named failures, one per root/condition.

#### TC-GH418-013 - The V1 key set is closed and file-class specific

**Scenario Type**: Unit
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-8, F-6, DM-4
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/v1-frontmatter.test.ts`
**Tags**: @backend, @unit, @negative

**Preconditions**:
- The check exports its key sets or a pure detector.

**Steps**:
1. For each of the 12 agent keys, inject it into an agent file and assert one finding naming that key.
2. For each of the 2 command keys, inject it into a command file and assert one finding.
3. Negative controls: `description`, `mode`, `claude`, `permissions`, `subagent`, `steps` produce no finding; `claude.model` (nested) produces no finding; `tools` in a command file produces no finding (the command set is `subtask`/`variant` only).

**Expected Outcome**:
- Every closed key is detected; no V2 key or nested key is a false positive.
- The file-class specificity is asserted, not assumed.

**Oracle**: Spec Appendix B (both closed sets).
**Evidence**: 14 positive arms and 7 negative arms, each named.

#### TC-GH418-014 - Aggregate chain, CI step, and the invariant's own wiring are pinned

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-9, F-6, F-11, RSK-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/ci-checks.test.ts` (literal-only), `tests/checks/ci-wiring.test.ts` (the invariant's own wiring block), `tests/checks/license-ci-binding.test.ts`, `tests/checks/privacy-ci-wiring.test.ts`, `tests/gate/changeset-precheck-wiring.test.ts` (cross-suite equality loop), `tests/checks/id-prefix-register-binding.test.ts` (declared, **nil delta**)
**Tags**: @backend, @gate, @ci

**Preconditions**:
- `bun run scripts/checks/v1-frontmatter.ts` is added to `package.json.scripts.check` immediately after `bun run scripts/checks/prompt-conformance.ts`, before the chain is read by any pin.

**Steps**:
1. Assert the chain names the invariant exactly once and adjacent to `bun run scripts/checks/prompt-conformance.ts`.
2. Assert `scripts.check` equals the pinned string:

   `pnpm lint && pnpm format:check && pnpm typecheck && bun run scripts/checks/changeset-precheck.ts && pnpm test && pnpm check:boundaries && bun run scripts/checks/allowlist-tripwire.ts && pnpm check:memory && pnpm check:forbidden-literals && bun run scripts/checks/new-code-naming.ts && pnpm check:vocabulary-prose && pnpm check:namespace-tree && bun run scripts/checks/id-prefix-register.ts && bun run scripts/checks/harness-seat-binding.ts && bun run scripts/checks/prompt-conformance.ts && bun run scripts/checks/v1-frontmatter.ts && bun run scripts/checks/help-guide-coverage.ts && bun run scripts/checks/exports-parity.ts`

3. Assert `ci.yml` `ts-invariants` runs the command in its own step, with no `continue-on-error`, `|| true`, `set +e`, or `exit 0`.
4. Assert `tests/checks/ci-wiring.test.ts` carries the invariant's own wiring block, mirroring the GH-422 seat-binding block: `manifest.scripts.check` contains the command, `ci.yml` contains the command, `scripts/checks/v1-frontmatter.ts` exists, and the three new suites (`tests/checks/v1-frontmatter.test.ts`, `tests/checks/agent-declaration-surface.test.ts`, `tests/checks/agent-resolution-fixture.test.ts`) exist so they ride the battery.
5. Assert `tests/checks/id-prefix-register-binding.test.ts` is **declared but not edited** with an executable line, the same one the plan runs at phase 4: `git diff --exit-code ece89cdad -- tests/checks/id-prefix-register-binding.test.ts` exits 0 with empty output, and the suite is green because its assertions are membership/adjacency and the insertion keeps `harness-seat-binding` immediately before `prompt-conformance`.
6. Assert `tests/fixtures/pins/workflow-topology.json` is not edited (TC-GH418-015 owns that check).
7. Assert `bun run scripts/checks/ci-topology.ts` and `bun test tests/structure/ci-topology-pin.test.ts` are green.

**Expected Outcome**:
- The three exact-string copies (`ci-checks`, `license-ci-binding`, `privacy-ci-wiring`) and the equality loop in `changeset-precheck-wiring` all move to the same new string; a one-sided edit fails by file name.
- `id-prefix-register-binding`'s membership/adjacency assertions still hold: `harness-seat-binding` immediately precedes `prompt-conformance`, and the new member sits immediately after it.
- `ci-wiring` states the invariant is wired in both places, so a chain-only or CI-only edit fails there; `ci-checks` stays literal-only (the exact string and its `without` array) and does not grow the wiring block.
- `id-prefix-register-binding` is a nil delta: declared in the pin surface, unedited, and proved unedited by the empty diff.
- `workflow-topology.json` is unchanged.
- The GH-422 adjacency assertion stays true because the insertion point is after `prompt-conformance`. If delivery inserts before it, the same pins must move and the adjacency must be re-pinned to `v1-frontmatter` → `prompt-conformance`.

**Oracle**: `package.json`, `.github/workflows/ci.yml`, and the pin suites' own literals.
**Evidence**: `bun test tests/checks/ci-checks.test.ts tests/checks/ci-wiring.test.ts tests/checks/license-ci-binding.test.ts tests/checks/privacy-ci-wiring.test.ts tests/checks/id-prefix-register-binding.test.ts tests/gate/changeset-precheck-wiring.test.ts tests/structure/ci-topology-pin.test.ts`, plus the empty diff for `id-prefix-register-binding.test.ts` (`git fetch origin main-tools` first — see §8.3).

#### TC-GH418-015 - CI topology fails an unwired top-level check and exempts the fixture subdirectory

**Scenario Type**: Negative
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-9, AC-22, F-6, F-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/ci-checks.test.ts` (topology failure arm), `tests/structure/ci-topology-pin.test.ts`
**Tags**: @backend, @ci, @negative

**Preconditions**:
- `ci-topology.ts` scans `scripts/checks/` at the top level only.

**Steps**:
1. Assert `bun run scripts/checks/ci-topology.ts` is green while `scripts/checks/agent-resolution/{compare,fixture}.ts` are absent from the chain and every CI job.
2. Add a synthetic top-level `scripts/checks/probe-unwired.ts` in a temp working copy; assert the topology check fails naming it.
3. Assert `tests/fixtures/pins/workflow-topology.json` is unchanged: the workflow file set, every job id set, and every trigger set are the same, because the change adds a step inside the existing `ts-invariants` job and no job is added, removed, or renamed. The pin has no `checkNames` slot for the new suites (`checkNames` covers only `tests/checks/ci-checks.test.ts` and `tests/checks/conformance-workflow.test.ts`), so the only edit that could be needed — a new `ci-checks` describe/test name being pinned — is decided by TC-GH418-015 step 4 and, if the delivered pin's `checkNames` array is left untouched, the run stays green.

**Expected Outcome**:
- The subdirectory is genuinely outside the scan (the `changeset/` precedent holds).
- An unwired top-level check fails by file name.
- The topology pin needs no edit: job sets and triggers unchanged, and no `checkNames` row is invented for a suite the pin does not track.

**Oracle**: `ci-topology.ts`'s own failure text, the pin file, and `tests/structure/ci-topology-pin.test.ts`.
**Evidence**: Green topology run plus one named failure and the pin equality test.

#### TC-GH418-016 - Check labels stay out of the product error register

**Scenario Type**: Manual
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-23, F-6
**Test Type(s)**: Manual
**Automation Level**: Manual
**Target Layer / Location**: Inspection over `packages/core/src/contracts/error-table.ts`, `doc/spec/**`, `scripts/checks/**`, `tests/checks/**`
**Tags**: @inspection, @security

**Preconditions**:
- Delivery complete; base ref available.

**Steps**:
1. `git diff --exit-code "$BASE" -- packages/core/src/contracts/error-table.ts` — must be empty.
2. `grep -rn "definition\.frontmatter\.v1-key\|definition\.layout" packages/ doc/spec/ scripts/checks/ tests/checks/` — must match only `scripts/checks/v1-frontmatter.ts`, `tests/checks/v1-frontmatter.test.ts`, and (if used) the check's own test.
3. `git diff --exit-code "$BASE" -- doc/spec/features/feature-error-contract.md` (or the result-contract page that declares the identity count) — must be empty.

**Expected Outcome**:
- Error table byte-identical; no `definition.*` identity anywhere in `packages/` or `doc/spec/`.
- The labels exist only as repository-check labels.

**Oracle**: The file diff against the base and the scoped grep.
**Evidence**: Three command outputs recorded verbatim in the change folder.

#### TC-GH418-017 - The live fixture resolves every custom agent against a control block

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-10, F-7, NFR-6, DM-5, RSK-2
**Test Type(s)**: E2E
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/agent-resolution/fixture.ts` (`bun run scripts/checks/agent-resolution/fixture.ts`)
**Tags**: @reference-host, @security

**Preconditions**:
- Reference host with `opencode v2.3.2`; the move and conversion are complete.
- The runner takes its scratch root from `--scratch <dir>` or its fixed POSIX default `/tmp`; it never derives it from `os.tmpdir()`. It rejects with exit 3, naming the offending ancestor, any root inside the repository or under an ancestor `.opencode`.
- Fixture runs unset `TMPDIR` (`env -u TMPDIR …`): this lane exports `TMPDIR=<checkout>/tmp/tmpdir`, which would place every scratch under the checkout and its `.opencode`.
- The runner isolates the harness: scratch `HOME`, scratch `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME`, `XDG_CACHE_HOME`, and `OPENCODE_DB`; a scratch project with no ancestor `.opencode`.
- The harness runs as `opencode --standalone debug agents` (the flag is accepted before or after the subcommand); it exits 0, writes no stderr, and leaves no surviving process.

**Steps**:
1. Run the fixture. The runner always writes a synthetic `control.md` (mode `all`, no `permissions`) into the selected `--project` (and into its own scratch project) beside the 25 copied definitions.
2. Assert the control resolves 6 rules: the 4-rule default prefix (`*|*|allow`, `read|*.env|ask`, `read|*.env.*|ask`, `read|*.env.example|allow`) followed by the 2-rule fixed tail (`browser|*|deny`, `skill|browser|deny`).
3. For each custom agent with N > 0, assert three slices against the control and the golden:
   - `resolved.slice(0, 4)` equals `control.slice(0, 4)` (the agent did not reorder or replace the prefix);
   - `resolved.slice(4 + N)` equals `control.slice(4)` (the agent did not perturb the tail);
   - `resolved.slice(4, 4 + N)` equals the golden's `expectedRules` element by element, after normalizing the scratch `HOME` prefix to `~` in resources (the harness expands `~/.config/gh/*` and `~/.kube/*` to absolute scratch-home paths).
4. For each custom agent with N = 0, assert `resolved.permissions` equals `control.permissions` — the 6 rules, in order.
5. Assert roster presence **first**: every golden id resolves. Then assert the resolved id set is a subset of the 25 golden ids plus the 7 built-ins (`build`, `compaction`, `explore`, `general`, `plan`, `summary`, `title`); the `control` id is allowed and excluded from the roster. No host-specific ambient id is named anywhere. Presence-first means a dropped file can never pass as a silent N = 0.
6. Assert `mode` matches the **golden**; `hidden` equals the golden value, or `false` when the golden does not declare it (an absent resolved `hidden` counts as `false`); `steps` equals the golden's declared value (`ceo-assistant` → 150) or is `null`/undefined when the golden declares none; the trimmed resolved `system` equals the body of the definition file copied into the scratch project — the comparator's fourth input — because the golden carries no body (DM-3).
7. Ancestor arm: point `--scratch` at a directory inside the checkout (or under any ancestor `.opencode`); assert exit 3, naming the offending ancestor, and no harness invocation.
8. Post-run process check: after the acceptance run and after the exit-3 arm, assert no `opencode` process whose working directory or `HOME` sits under the scratch root survives (`pgrep -af opencode` filtered by the scratch path is empty), **excluding the runner's own process tree** — its own command line carries the `--scratch`/`--project` path, so an unfiltered scan would report the runner itself.

**Expected Outcome**:
- 25/25 custom agents resolve; the prefix and tail equal the control on every one; the declared block equals the golden after `~` normalization; the id set is a subset of roster plus built-ins.
- `--scratch` inside the repository is refused with exit 3 rather than run against the checkout configuration, and no `opencode` process survives any arm.
- The evidence artifact `reference-host-resolution.json` + `.md` is written with the harness version, the run date, the invocation, the isolated roots, and the control block.

**Oracle**: The control block (prefix and tail) and the golden's `expectedRules` — not the file's own array (DEC-11).
**Evidence**: Exit 0, the filtered 25-agent artifact with the control, the `--standalone` exit/stderr observations, the exit-3 ancestor arm, the post-run process check, and the recorded duration (≤ 120 s).

#### TC-GH418-018 - Golden-anchored mutation and the four-way exit contract

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-11, F-7, NFR-6, DEC-11
**Test Type(s)**: E2E
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/agent-resolution/fixture.ts`
**Tags**: @reference-host, @negative

**Preconditions**:
- A scratch copy of `.opencode/agents` the runner may mutate; the committed golden stays read-only.
- The base V1 definitions at `ece89cdad` are reachable: arm 2(a) needs the pre-migration `reviewer.md` (V1 `tools`, no `permissions`). The post-migration file cannot stand in — it carries `permissions` and no `tools`, so adding a V2 key would make it a valid V2 file that resolves.

**Steps**:
1. Run `--mutate <agent> <action> [resource] [effect]`: the runner copies the repository definitions to a scratch project, removes exactly that rule from the named file, runs, and must exit 1 naming the agent and the rule (for example `--mutate reviewer webfetch '*' deny`, a rule `reviewer` actually declares). The committed golden is unchanged, so the comparison is declaration-anchored, not file-anchored.
2. Two mixed-format sub-arms, because the harness treats the two forms differently:
   - **(a) V1 `tools` beside a V2 key.** Take the base V1 `reviewer.md` from `ece89cdad`, add one V2 key (for example `request: {}`), and place it in the scratch project. The harness reads the file as V2, ignores the V1 `tools`, and the agent still resolves — with only the 6-rule skeleton. Assert the fixture exits 1 on the **declared block**, naming `reviewer` and the first golden rule that was not loaded (the first expected rule, since none loaded).
   - **(b) singular `permission:` array.** A copied file whose `permission` key holds an array is dropped by the harness with exit 0 and only a log WARN. Assert the fixture exits 1 on the **missing roster agent**, before any permission comparison.
3. Mask the binary from `PATH`; assert exit 2 and `agent-resolution: harness binary not found`.
4. Repeat with `--allow-skip`; assert exit 0 and a printed skip reason.
5. Force a harness invocation, parse, or timeout failure (a stub `opencode` that exits non-zero, prints non-JSON, or hangs); assert exit **3**, distinct from a mismatch, and assert `--allow-skip` does **not** suppress it (exit 3 is never skippable).
6. `--mutate` target that matches no rule (for example `--mutate reviewer read '*.env.example'`, which `reviewer` does not declare): assert exit **3**, never 0 and never a silent no-op.
7. Assert no mismatch arm exits 0 and no infrastructure arm is reported as a mismatch.
8. The plan's phase-4 smoke runs the exit-3 stub arm; it needs no harness, so it is expected to pass there rather than first fail in phase 6.

**Expected Outcome**:
- 1 on mismatch (including the V1-fields-ignored skeleton and the dropped-file roster miss), 2 on missing binary, **3 on infrastructure failure and on a `--mutate` target that matches no rule (never skippable)**, 0 only on an explicit `--allow-skip`.
- Every mismatch message names both the agent and the rule; a dropped file is named as a missing roster agent.

**Oracle**: The documented exit contract (0/1/2/3) against the golden.
**Evidence**: Seven captured runs (1, 1a, 1b, 2, 0, 3-stub, 3-no-match) with their stderr lines.

#### TC-GH418-019 - Comparator proof: six named failures and one passing corner, offline

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-22, F-7, NFR-7
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/agent-resolution-fixture.test.ts`
**Tags**: @backend, @unit, @negative

**Preconditions**:
- `compare.ts` exports a pure comparator with **four inputs**: the resolved JSON, the committed golden, the scratch home (for `~` normalization), and the definition bodies copied into the scratch project (the body oracle and the changed-body arm).

**Steps**:
1. Six **distinct** failing arms, each asserting a finding naming the agent and the delta:
   - **removed rule** — the declared block is one rule short (the truncated-block family, detailed in TC-GH418-021);
   - **V1-fields-ignored skeleton** — a file read as V2 with only the 6-rule skeleton, so the declared block is the tail rules where golden rules are expected;
   - **dropped file (roster)** — a singular `permission:` array drops the file; the agent is absent;
   - **ambient id** — an id outside the 25 golden ids + `control` + the 7 built-ins is planted in the resolved set and reported as an isolation leak;
   - **changed mode**;
   - **changed body**.
2. One passing corner: a clean fixture (resolved equals the golden, after `~` normalization) returns no findings.
3. Assert every arm uses `effect` vocabulary (`deny`, `allow`, `ask`) and never a V1 boolean (`true`/`false`).
4. Assert the suite imports no network transport and no child-process seam.

**Expected Outcome**:
- Six distinct failures by name plus the N = 0 corner; offline by import surface.
- Each arm fails on its own path and message, not a shared count; the ambient-id arm is the RSK-2 isolation oracle.

**Oracle**: The comparator's findings against the golden's `expectedRules` and the closed id set.
**Evidence**: `bun test tests/checks/agent-resolution-fixture.test.ts`, ≤ 5 s, no network.

#### TC-GH418-020 - The passing corner: N = 0 equals the control block

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-22, AC-10, F-7
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/agent-resolution-fixture.test.ts`
**Tags**: @backend, @unit

**Preconditions**:
- A declaration-free agent (N = 0) and a resolved array that is prefix + tail.

**Steps**:
1. Assert the declaration-free agent's `resolved.permissions` equals the control's 6 rules (prefix and tail) and that no declared expectation is recorded.
2. Prove the `slice(-0)` trap behaviourally: a comparator using `slice(-N)` would compare the whole array and fail this arm; assert the arm passes. The test does not assert an implementation shape — only that N = 0 compares no declared block.
3. Add a 26th declaration-free agent to the scratch roster; assert it must resolve and is not tail-compared.

**Expected Outcome**:
- The corner passes by equality with the control; no declared block is compared for N = 0.
- Resolution is still required for the 17 declaration-free agents.

**Oracle**: `resolved.permissions == control.permissions` (spec §5.1.7).
**Evidence**: The passing corner plus the `slice(-0)` behavioural arm.

#### TC-GH418-021 - The removed-rule arm fails by agent and rule on a short declared block

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-22, AC-10
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/agent-resolution-fixture.test.ts`
**Tags**: @backend, @unit, @negative

**Preconditions**:
- A declaration-bearing agent (N > 0) whose resolved block carries fewer than N golden rules.

**Steps**:
1. Produce the short block two ways: drop one declared rule (`--mutate`) and truncate the resolved block below N.
2. Assert both are the **same** comparator path — the declared block is one or more rules short — and both fail by name, naming the agent and the first missing rule.
3. Assert the comparator does not clamp N to the available length and does not silently re-slice; a short block never compares equal and is never reported as an N = 0 pass.

**Expected Outcome**:
- Failure by name for the removed rule and for the truncated block; no false pass.
- This is the **removed-rule arm** of TC-GH418-019, not a seventh arm: a removal is a short block.

**Oracle**: The golden's declared length N against the resolved block between the prefix and the tail.
**Evidence**: Two named failures (one removed rule, one truncated block) proving the same path.

#### TC-GH418-022 - The comparator is pure and the subdirectory stays outside the gates

**Scenario Type**: Structure
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-22, F-7
**Test Type(s)**: Unit (structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/agent-resolution-fixture.test.ts` (source scan) + `bun run scripts/checks/ci-topology.ts`
**Tags**: @backend, @structure

**Preconditions**:
- `compare.ts` and `fixture.ts` are delivered.

**Steps**:
1. Scan `compare.ts`'s source for `node:fs`, `node:child_process`, `Bun.spawn`, `fetch(`, and any harness invocation; assert none — all I/O lives in `fixture.ts`.
2. Assert `fixture.ts` documents and implements `bun run scripts/checks/agent-resolution/fixture.ts [--scratch <dir>] [--golden <path>] [--project <dir>] [--allow-skip] [--mutate <agent> <action> [resource] [effect]]` (the scratch root defaults to `/tmp`, never `os.tmpdir()`; the golden defaults to `tests/fixtures/agent-permissions/roster.json`), the isolated environment (`HOME`, the four `XDG_*` roots, `OPENCODE_DB`), the `opencode --standalone debug agents` invocation with no surviving process, the always-written synthetic `control.md`, the exit-3 rejection of an in-repository or ancestor-`.opencode` root, and the **0/1/2/3** exit contract.
3. Assert `ci-topology.ts` is green and neither file appears in `package.json.scripts.check` or a CI step.

**Expected Outcome**:
- The comparator is pure; the runner is the only I/O edge and it implements the documented contract.
- The subdirectory is outside the topology scan and the chain.

**Oracle**: Import surface, the runner's own contract text, and the topology check.
**Evidence**: Source-scan result and the green topology run.

#### TC-GH418-023 - Installer writes the plural destinations, copies by name, and is idempotent

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-13, F-9, NFR-9
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh` (sources `install.sh`)
**Tags**: @bash, @installer

**Preconditions**:
- A mock ADOS source tree with `.opencode/agents` and `.opencode/commands`.

**Steps**:
1. Call the global file installer against a scratch `OPENCODE_GLOBAL_DIR`; assert `agents/` and `commands/` are created and each source file exists at the same basename.
2. Assert `_added` equals the source file count and no file lands in a singular directory.
3. Re-run over unchanged sources; assert zero `_added`/`_updated` increments and byte-identical destinations.
4. Update one source file; re-run; assert exactly one update and the same basename.

**Expected Outcome**:
- Plural destinations, copy by name, one update on change, zero on a clean re-run.

**Oracle**: Destination tree and the script's own counters.
**Evidence**: `bash scripts/.tests/test-install.sh` — the installer section's `run_test` lines, all green.

#### TC-GH418-024 - Repository detection probes the plural source roots

**Scenario Type**: Happy Path
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-13, F-9, RSK-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh` (`resolve_source_dir`)
**Tags**: @bash, @installer

**Preconditions**:
- Two mock layouts: the script's own repository, and the installed repository under `ADOS_REPO_DIR`.

**Steps**:
1. In each layout, create only `.opencode/agents` + `.opencode/commands` and assert detection resolves the root.
2. Create only the singular directories and assert detection does **not** resolve (the plural probe is the contract).
3. Assert the error text still tells the adopter to install globally or set `ADOS_SOURCE_DIR`.

**Expected Outcome**:
- Both detections succeed on the plural roots and fail on a singular-only layout.

**Oracle**: `resolve_source_dir`'s resolved path and exit.
**Evidence**: Two positive and two negative `run_test` results.

#### TC-GH418-025 - Help text names the plural global destinations and claims no local one

**Scenario Type**: Happy Path
**Impact Level**: Medium
**Priority**: Medium
**Related IDs**: AC-13, F-9
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh`
**Tags**: @bash, @installer

**Preconditions**:
- `--help` exits 0.

**Steps**:
1. Capture `install.sh --help`.
2. Assert it contains `~/.config/opencode/agents/` and `~/.config/opencode/commands/` for `--global`.
3. Assert the help block carries no local definition-destination row: `--local` installs repository docs and scripts only, so no `--local` definition destination is claimed.
4. Assert no singular destination string remains in the help block.

**Expected Outcome**:
- The two plural global destination strings are present; no local definition destination is claimed and no singular destination string appears.
- `--local` is still documented as a mode (the mode list is unchanged); only the false definition destination is gone.

**Oracle**: The help block as printed.
**Evidence**: Captured `--help` output in the test.

#### TC-GH418-026 - Installer deletes nothing: unrelated and prior singular entries survive

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-13, NFR-9, NG-7, RSK-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh`
**Tags**: @bash, @installer, @negative

**Preconditions**:
- A destination pre-seeded with (a) a hand-authored file inside `agents/` that no source provides, and (b) a file inside the prior singular `agent/` directory.

**Steps**:
1. Run the global install.
2. Assert both seeded entries still exist with unchanged bytes.
3. Assert the script's removal counter is zero and its "removed" message never prints.

**Expected Outcome**:
- Both survive; no stale definition is pruned (RSK-1 is documented, not solved by deletion).

**Oracle**: Byte comparison of the seeded entries before and after.
**Evidence**: Two survival assertions plus the removal-counter assertion.

#### TC-GH418-027 - The #415 revision clause is recorded outstanding and never claimed

**Scenario Type**: Manual
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-14, F-9, DEC-1, NG-4
**Test Type(s)**: Manual
**Automation Level**: Manual
**Target Layer / Location**: Inspection over the spec, the plan, and the phase-7 pages
**Tags**: @inspection

**Preconditions**:
- The plan and the phase-7 docs exist.

**Steps**:
1. `grep -rn "install status" doc/changes/2026-12/2026-12-02--GH-418--harness-current-file-format/ doc/spec/features/feature-install-lifecycle.md doc/guides/*.md` — every hit must carry `#415` and an outstanding/not-delivered qualifier.
2. Assert no hit reads as delivered (e.g. "install status reports the revision" without `#415`/not delivered).
3. Assert the spec §18, the pm-notes C1 entry, and the plan's declared scope all carry the split.

**Expected Outcome**:
- The clause appears only as outstanding; no release note or page claims it.

**Oracle**: The grep set plus a reading of each hit.
**Evidence**: The grep output and a one-line note per hit in the change folder.

#### TC-GH418-028 - Plugin rebuild: 46 files (25 agents + 20 skills + manifest), new headers, byte-identical second build

**Scenario Type**: Happy Path
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-15, F-10, NFR-8, NG-9
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-build-claude-plugin.sh`
**Tags**: @bash, @plugin

**Preconditions**:
- Sources moved to the plural roots; the generator reads them.

**Steps**:
1. Build into a scratch output dir; assert 25 agent files, 20 skill directories, `.claude-plugin/plugin.json`, and 46 files in total (`find .ados-claude -type f | wc -l`).
2. Assert every generated source header names the plural source path of its own definition file (`.opencode/agents/*.md` / `.opencode/commands/*.md`) and the regeneration command.
3. Build twice; byte-compare the two output trees.
4. Assert `claude.model` still selects the generated model and defaults to `sonnet`; assert the fixed `allowed-tools` list is unchanged.

**Expected Outcome**:
- 25/20/manifest = 46 files; plural headers; second build byte-identical; transformation contract unchanged.
- A 45-file expectation (which omits the manifest) fails the count assertion.

**Oracle**: File counts, header strings, and byte equality.
**Evidence**: `bash scripts/.tests/test-build-claude-plugin.sh` green, including `test_committed_plugin_matches_fresh_build`.

#### TC-GH418-029 - The plugin freshness gate and the 1:1 invariant are green

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-15, F-10, NFR-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `.github/workflows/ci.yml` job `verify-claude-build`
**Tags**: @ci

**Preconditions**:
- The regenerated `.ados-claude/` is committed in the same delivery.

**Steps**:
1. Run `./scripts/build-claude-plugin.sh` locally; assert `git status --porcelain .ados-claude` is empty.
2. Read the CI run: `verify-claude-build` green.
3. Assert every changed `.opencode/agents|commands` file has its generated counterpart in the same commit (no orphan), and that the committed tree remains 46 files (25 agents + 20 skills + the manifest).

**Expected Outcome**:
- Freshness gate green; zero drift; 1:1 pairing holds; 46 generated files, not 45.

**Oracle**: The CI job verdict and the working-tree diff.
**Evidence**: The green job link and the empty `git status` output.

#### TC-GH418-030 - Prompt conformance visits all 45 definition files and fails an empty root

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-16, F-11, NFR-3, RSK-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/prompt-conformance.ts`; `tests/checks/prompt-conformance.test.ts`, `tests/checks/prompt-conformance-mutants.test.ts`; `tests/fixtures/prompt-inventory/lifecycle.json`
**Tags**: @backend, @gate

**Preconditions**:
- The inventory's `scanRoots` and each prompt `path` point at the plural roots.

**Steps**:
1. Run `bun run scripts/checks/prompt-conformance.ts`; assert exit 0.
2. Assert the scanned file set equals all 25 + 20 definition files. This is a coverage assertion in the test, in either form AC-16 allows: a counted walk (the visited set equals 45) or a planted file in each root that the walker must visit. The check's own success line still prints its 7 inventory prompts and is **not** used as the 45-file oracle.
3. Point a declared root at an absent directory and at an empty directory; assert each is a finding.
4. Run the mutant suite; assert every mutant still fails by rule.

**Expected Outcome**:
- 45 files visited, zero findings; absent/empty root fails; mutants fail by rule.
- The 7 inventory paths resolve under `.opencode/agents`/`.opencode/commands`.
- A new definition file added without being visited fails the coverage assertion, and a planted sentinel under `.opencode/agents` or `.opencode/commands` that the walker misses fails by path; the check's `N prompt(s) clean` line is irrelevant to this case.

**Oracle**: The walked-file set compared to the directory listing, not the check's stdout.
**Evidence**: `bun test tests/checks/prompt-conformance.test.ts tests/checks/prompt-conformance-mutants.test.ts`.

#### TC-GH418-031 - Vocabulary conformance governs the plural roots and fails an absent root

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-16, F-11
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/vocabulary-prose.ts`, `tests/checks/vocabulary-prose.test.ts`
**Tags**: @backend, @gate

**Preconditions**:
- `GOVERNED_MARKDOWN_ROOTS` names the plural roots.

**Steps**:
1. Run the scan; assert exit 0 on the delivered tree.
2. Assert the governed root list contains `.opencode/agents` and `.opencode/commands` and not the singular roots.
3. Remove a governed root in a temp tree; assert a finding rather than a silent pass.
4. Assert a stale baseline entry still fails the check (unchanged contract).

**Expected Outcome**:
- Plural roots, non-vacuous, baseline discipline intact.

**Oracle**: The exported root list and the check's findings.
**Evidence**: `bun test tests/checks/vocabulary-prose.test.ts` plus the scan's exit code.

#### TC-GH418-032 - Seat binding sees 25 checkout identities and fails an empty directory

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-16, F-11, RSK-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/harness-seat-binding.ts`; `tests/checks/harness-seat-binding-invariant.test.ts`, `tests/structure/harness-seat-binding-roster.test.ts`
**Tags**: @backend, @gate

**Preconditions**:
- The checkout roster reads `.opencode/agents`.

**Steps**:
1. Run `bun run scripts/checks/harness-seat-binding.ts`; assert exit 0.
2. Assert `report.roster.length === 25`.
3. Point the checkout directory at an absent and an empty directory; assert the `nothing-examined` finding, not an empty roster pass.
4. Confirm the committed seat-binding block (25 entries) is unchanged.

**Expected Outcome**:
- 25 identities; empty/absent directory fails by class; configuration block untouched.

**Oracle**: The check's report and its `nothing-examined` class.
**Evidence**: `bun test tests/checks/harness-seat-binding-invariant.test.ts tests/structure/harness-seat-binding-roster.test.ts`.

#### TC-GH418-033 - The CLI checkout roster reads `.opencode/agents` and sees 25

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-16, F-11
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `packages/cli/src/production.ts`; `tests/structure/harness-seat-binding-roster.test.ts`, `tests/behaviour/seat-binding-admission.test.ts`
**Tags**: @backend, @cli

**Preconditions**:
- The composition path is updated to the plural root.

**Steps**:
1. Assert `packages/cli/src/production.ts` contains `.opencode/agents` and no `.opencode/agent"` literal.
2. Assert the roster test sees 25 identities from the plural root.
3. Assert the admission behaviour test is green, including the "missing directory yields an empty source" arm (kept behaviour) and the 25/26 refusal arm.

**Expected Outcome**:
- Plural read path; 25 identities seen; the documented empty-source behaviour preserved.

**Oracle**: Source literal plus the roster count.
**Evidence**: `bun test tests/structure/harness-seat-binding-roster.test.ts tests/behaviour/seat-binding-admission.test.ts` and the grep.

#### TC-GH418-034 - No in-repository consumer still reads a singular root

**Scenario Type**: Manual
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-16, F-11, RSK-8
**Test Type(s)**: Manual
**Automation Level**: Manual
**Target Layer / Location**: Inspection over scripts, packages, tests, fixtures, `.opencode`, `.ai`, `.github`
**Tags**: @inspection

**Preconditions**:
- The sweep is complete; historical folders are excluded by design (NG-8).

**Steps**:
1. Sweep code and tests with **both** shapes — the in-repository root and the installed global directory:

   `grep -rnE --include='*.ts' --include='*.sh' --include='*.json' --include='*.jsonc' --include='*.yml' -e '\.opencode/(agent|command)([^a-zA-Z]|$)' -e 'opencode/(agent|command)([^a-zA-Z]|$)' packages scripts tests .github .ai scripts/.tests`

2. Sweep the layout statements: `grep -rnE -e '\.opencode/(agent|command)([^a-zA-Z]|$)' AGENTS.md README.md .opencode/README.md doc/documentation-handbook.md doc/00-index.md doc/overview/glossary.md doc/guides`.
3. Classify every hit against the §5.1.11 carve-out. A hit is acceptable only as one of:
   - **historical or reported pages** — `doc/changes/**`, `doc/decisions/**`, the migration's own evidence artifacts, and the reported-not-declared planning pages of §8.3 (TQ-8);
   - **(a) detectors** — `scripts/checks/v1-frontmatter.ts` and `tests/checks/v1-frontmatter.test.ts`, which carry the legacy layout literals by design (§5.1.6 non-vacuity);
   - **(b) the uninstaller pair** — `scripts/uninstall.sh` and `scripts/.tests/test-uninstall.sh`, where every singular reference is a by-name removal target (step 4);
   - **(c) singular-layout test fixtures** — `scripts/.tests/test-install.sh`, whose singular-only mock source is the layout the detection must refuse and whose prior singular destination entry is the file the installer must leave untouched (NG-7, NFR-9).

   Everything outside those classes is a finding.
4. Assert the uninstaller's **removal-target shape**, not a plural-only string: every singular `agent`/`command` reference in `scripts/uninstall.sh` is a by-name removal target — a `…_dir="${OPENCODE_GLOBAL_DIR}/agent"` (or `/command`) binding used only inside `remove_global_agents`/`remove_global_commands` while looping `ADOS_AGENT_FILES`/`ADOS_COMMAND_FILES` — and never a source read. Assert each singular hit lies inside those two functions and inside their loop. The suite's prior-singular fixture (`scripts/.tests/test-uninstall.sh`, the `"${base}/opencode/agent"` form) is allowed as the removal-target fixture.
5. Run `bash scripts/.tests/test-add-header-location.sh`; assert the default-path assertion expects `.opencode/agents` and `.opencode/commands` (not the singular roots) and that the help text shows the plural example.

**Expected Outcome**:
- **Zero hits outside the carve-out carriers** — code, tests, fixtures, workflows, guides, and root layout statements, including the installed-directory form that a `.opencode/`-only pattern cannot see. Hits in classes (a) to (c) are admitted, and the uninstaller's shape is checked at step 4 while the install-suite fixtures are the same arms TC-GH418-024 and TC-GH418-026 already assert.
- Every singular reference in `scripts/uninstall.sh` is a by-name removal target over `ADOS_AGENT_FILES`/`ADOS_COMMAND_FILES` from the prior singular directories, never a source read; the test suite's prior-singular fixture is allowed. A singular reference used as an input path is a finding.

**Oracle**: The two grep result sets classified by path against the four carve-out classes, plus the removal-target shape of every singular reference in `uninstall.sh`.
**Evidence**: Both outputs, the accepted-hit list, and the per-hit classification of the uninstaller references (function + loop).

#### TC-GH418-035 - Every §16.1.1 page is free of stale phrases and carries its required ones

**Scenario Type**: Manual
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-17, F-12, RSK-8
**Test Type(s)**: Manual
**Automation Level**: Manual
**Target Layer / Location**: Inspection per the §16.1.1 table (phase 7)
**Tags**: @docs, @inspection

**Preconditions**:
- Phase 7 docs are written.

**Steps**:
1. For each page in the §16.1.1 table **except `feature-install-lifecycle.md`** (its installed-global sentence needs a sentence scope, step 1b), run the stale check, e.g.:

   `for p in doc/spec/features/feature-agents-and-commands.md doc/spec/features/feature-claude-plugin-generation.md doc/spec/features/feature-local-code-review.md doc/spec/features/feature-remote-code-review.md doc/spec/features/feature-bootstrapper.md doc/spec/features/feature-decision-making.md doc/spec/features/feature-delivery-lifecycle.md doc/spec/features/feature-external-researcher.md doc/spec/features/feature-cli-entrypoint.md doc/spec/features/feature-monorepo-scaffold-toolchain.md doc/spec/features/feature-quality-gates-and-pr.md doc/quality/test-specs/test-spec-autonomous-delivery.md AGENTS.md README.md .opencode/README.md doc/guides/adding-tool-support.md doc/documentation-handbook.md doc/00-index.md doc/overview/glossary.md; do grep -Hn -e '\.opencode/agent/' -e '\.opencode/command/' -e 'subtask: true' -e 'subtask: false' -e 'uses singular folders' -e 'V1 frontmatter' -e 'deprecated translation' -e 'seventeen steps' "$p"; done`

   and require zero hits.

1b. Scope `feature-install-lifecycle.md` to the §16.1.1 row's own scope — the **installer destination sentence**: `grep -nE 'opencode/(agent|command)([^a-zA-Z]|$)' doc/spec/features/feature-install-lifecycle.md`. Every hit must sit in a sentence that names removal (`remove`, `uninstall`, `prior`, `stale`, or `duplicate`), which admits the uninstaller's prior-directory removal targets; the installer-destination sentence must contain no singular destination and must name `~/.config/opencode/agents` and `~/.config/opencode/commands`.

2. Verify required phrases per row, e.g. `grep -n '\.opencode/agents/' doc/spec/features/feature-agents-and-commands.md`, `grep -n 'V1-frontmatter invariant' doc/spec/features/feature-agents-and-commands.md AGENTS.md`, `grep -n 'harness-resolution fixture\|no declared restriction can be silently lost' doc/spec/features/feature-agents-and-commands.md`, `grep -n '#415' doc/spec/features/feature-install-lifecycle.md`, `grep -n 'subagent: false' doc/spec/features/feature-bootstrapper.md`.
   - `grep -n 'duplicate-directory condition' doc/spec/features/feature-install-lifecycle.md` — present, stated as the **adopter-facing condition** (an adopter who reinstalls keeps both copies until the prior singular directories are removed), which is what AC-17 requires. The one-time reference-host cleanup is a PR-body obligation in the plan's phase 7, not a current-truth statement, so this case does not require it on the page;
   - read the reference-host oracle paragraph on `feature-agents-and-commands.md` and confirm it states what the fixture actually compares: the 4-rule default prefix, the agent's declared block, and the 2-rule fixed tail (`browser * deny`, `skill browser deny`). This is a reading check, not a phrase grep, because the spec's phrase table owns the exact wording.
3. Verify the aggregate count and member list on the three pages that enumerate it:
   - `grep -n 'eighteen steps' doc/spec/features/feature-monorepo-scaffold-toolchain.md doc/spec/features/feature-quality-gates-and-pr.md doc/overview/glossary.md` — present on all three (the §16.1.1 required cell for each);
   - `grep -n 'v1-frontmatter' doc/spec/features/feature-monorepo-scaffold-toolchain.md doc/spec/features/feature-quality-gates-and-pr.md` — the enumerated list names the new member immediately after the prompt scan (`prompt-conformance` → `v1-frontmatter` → `help-guide-coverage` → `exports-parity`); the §16.1.1 glossary row pins only `eighteen steps`, so read its "Aggregate check" entry and confirm the enumerated members include `v1-frontmatter` rather than grepping for it;
   - `grep -n 'seventeen steps' doc/spec/features/feature-monorepo-scaffold-toolchain.md doc/spec/features/feature-quality-gates-and-pr.md doc/overview/glossary.md` — zero hits.
4. Verify the singular path on the current-truth test spec: `grep -n '\.opencode/agents/' doc/quality/test-specs/test-spec-autonomous-delivery.md` is present and `grep -n '\.opencode/agent/'` is absent.
5. Confirm the sampling-equivalence sentence and the fixture paragraph exist on `feature-agents-and-commands.md`.

**Expected Outcome**:
- Zero stale hits outside the installer-destination sentence's permitted uninstaller mention; every required phrase present on the page that states that surface.
- The three aggregate-enumerating pages read `eighteen steps` with the new member in position, and the current-truth test spec names the plural path.
- `feature-install-lifecycle.md` carries the `duplicate-directory condition` phrase as the adopter-facing condition, and `feature-agents-and-commands.md` states the harness prefix, the declared block, and the fixed tail the reference-host oracle uses. No host-specific one-time cleanup is required on a current-truth page.
- A page deleted from a row during phase 7 has the reason recorded on the change (spec §16.1.1 note).

**Oracle**: The §16.1.1 table row by row, plus the delivered chain string (18 steps) for the three enumerating pages.
**Evidence**: Three command outputs plus a per-row checklist signed off in the change folder.

**Notes / Clarifications**:
- Four of these pages — `doc/spec/features/feature-monorepo-scaffold-toolchain.md`, `doc/spec/features/feature-quality-gates-and-pr.md`, `doc/overview/glossary.md`, and `doc/quality/test-specs/test-spec-autonomous-delivery.md` — are declared by the delivery plan rather than listed in spec §16.1, on the GH-423 F16 precedent: each states a surface this change moves (the aggregate count/list, or a definition path on a `status: Current` page).

#### TC-GH418-036 - `toolsmith` teaches only the current authoring format

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-19, F-14, DEC-10
**Test Type(s)**: Unit (structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/agent-declaration-surface.test.ts` (body arms for `toolsmith.md`)
**Tags**: @backend, @docs

**Preconditions**:
- The `toolsmith` body conversion is complete.

**Steps**:
1. Assert the body contains `permissions:` in its example and no `tools:` example.
2. Assert no body occurrence of `temperature`, `reasoningEffort`, `textVerbosity`, `maxSteps`.
3. Assert the "prefer `subagent: true`" rule, the subtask-usage step phrase, and both examples use `subagent`.
4. Assert no field-name occurrence of `subtask` remains, while the generic "subagents/subtasks" context rule is explicitly allowed.

**Expected Outcome**:
- Examples are V2; the one allowed generic mention stays; any remaining `subtask:` or field mention fails by line.
- Plural paths appear in both examples.

**Oracle**: Spec §5.1.14 and §5.1.3's body-level note.
**Evidence**: `bun test tests/checks/agent-declaration-surface.test.ts` with the four body assertions.

#### TC-GH418-037 - 42 of 45 bodies equal their pre-migration bodies; three exceptions

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-21, NFR-4, DM-1, DM-2
**Test Type(s)**: Manual (scripted)
**Automation Level**: Manual
**Target Layer / Location**: Inspection over the base commit and the delivered tree; manifest in the change folder
**Tags**: @inspection, @docs

**Preconditions**:
- `pre-migration-body-hashes.json` was captured from the base commit **before** the move; the base ref is reachable.

**Steps**:
1. For every agent and command, extract the body (everything after the second `---` line) from the base commit and hash it:

   `for f in $(git ls-tree -r --name-only "$BASE" .opencode/agent .opencode/command); do printf '%s %s\n' "$(git show "$BASE:$f" | awk 'BEGIN{n=0} /^---$/{n++; next} n>=2' | sha256sum | cut -d' ' -f1)" "$f"; done | sort -k2`

2. Recompute the same hashes over the delivered plural tree.
3. Compare to the manifest; require equality for **42** files and allow exactly three body exceptions:
   - `agents/toolsmith.md` — the authoring examples (`permissions`, `subagent`, plural paths, no sampling/`maxSteps`);
   - `commands/bootstrap.md` — the one `subtask: false` → `subagent: false` sentence;
   - `agents/ceo.md` — the two protected-path literals in `autonomous_merge_policy` (`.opencode/agent/ceo.md` and `.opencode/agent/ceo-assistant.md`) move to `.opencode/agents/...`; the merge guard must name a file that exists after the move.
   The `source` frontmatter link is a fourth, *frontmatter* difference and is exempt by definition (it is not body).
4. For each of the three exceptions, diff the body line by line. For `ceo.md`, assert exactly those two literals changed on that one bullet and no other character of the policy, role, or instruction set moved.

**Expected Outcome**:
- **42/45** bodies byte-identical; 3 with only the stated edits; zero other instruction, role, or template sentence changed.
- The manifest's `commit` field equals the recorded base and its `exceptions` array carries the three body exceptions.

**Oracle**: The pre-migration hash manifest, plus a line-level diff for the three exceptions.
**Evidence**: The comparison table and the three exception diffs recorded in the change folder.

**Notes / Clarifications**:
- The third exception is AC-21's correction: a byte-identical `ceo.md` would leave its merge guard pointing at `.opencode/agent/ceo.md`, a path the change deletes. A 43/45 expectation is therefore wrong and fails on `ceo.md` by path.

#### TC-GH418-038 - Configuration and binding are byte-unchanged

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-18, F-13, NFR-10, NG-5, NG-6
**Test Type(s)**: Unit (structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/harness-seat-binding-config.test.ts` — its `checkoutAgents` helper (around line 47) derives the roster from `.opencode/agent` and moves that one literal to `.opencode/agents`; the assertions are untouched — plus inspection
**Tags**: @backend, @config

**Preconditions**:
- `.opencode/opencode.jsonc` and `packages/core/src/contracts/harness.ts` are untouched.

**Steps**:
1. `git diff --exit-code "$BASE" -- .opencode/opencode.jsonc packages/core/src/contracts/harness.ts`.
2. Assert 25 `OC_JAISHIP_AGENT_*_MODEL` references and 25 `claude.model` hints with the 11 `opus` / 12 `sonnet` / 2 `haiku` split.
3. Assert no `#variant` is appended to any reference.
4. Assert `HARNESS_SUPPORTED_VERSION_WINDOW.minors` is `["2.3","2.2"]`.
5. Assert the helper reads the plural root: `grep -n '\.opencode/agents' tests/structure/harness-seat-binding-config.test.ts` finds it and `grep -n '\.opencode/agent\"'` finds nothing.
6. Run the seat-binding configuration suite and assert it is green with the 25-agent roster.

**Expected Outcome**:
- Byte-identical configuration and window; 25/25 references and hints; no variant.
- The suite's roster helper reads the plural root. Before that one-literal edit the helper sees an empty roster and `TC-SEATB-CONF-001` fails — a visible failure, not a silent pass.

**Oracle**: The base-commit diff, the value greps, and the suite's roster equality.
**Evidence**: Empty diff output, the three counts, the helper grep, and `bun test tests/structure/harness-seat-binding-config.test.ts`.

#### TC-GH418-039 - One changeset for the five fixed packages precedes the first gate

**Scenario Type**: Happy Path
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-20, §16.2, A-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/changeset-precheck.ts`; `tests/checks/changeset-precheck.test.ts`, `tests/structure/changeset-additivity.test.ts`
**Tags**: @gate

**Preconditions**:
- The changeset file exists before the first `pnpm check`.

**Steps**:
1. Run `bun run scripts/checks/changeset-precheck.ts`; assert exit 0 (`satisfied`).
2. Assert exactly one added changeset names `@delivery-os/core`, `@delivery-os/adapters`, `@delivery-os/cli`, `@delivery-os/mcp`, `@delivery-os/opencode`, with `@delivery-os/testkit` absent and a non-empty body.
3. Assert the added changeset declares all five packages at **`minor`**, which is AC-20's bump as corrected in spec v1.1 and the level `tests/structure/changeset-additivity.test.ts` (`TC-SYNC-011`) requires. A `patch` entry fails the additivity invariant by name: `changeset.bump.not-minor` naming the package (for example `@delivery-os/cli`), the changeset file, and `expected minor`.
4. Assert the first gate run recorded in the change folder is after the changeset commit (a gate run before it exits 1 with `missing changeset` and spawns no test).
5. Run `bun test tests/checks/changeset-precheck.test.ts tests/structure/changeset-additivity.test.ts`.

**Expected Outcome**:
- `satisfied` verdict; exactly one changeset; five packages at `minor`; non-empty body; the fixed-group config unchanged.
- The additivity invariant is green; the pinned 64-file baseline keeps its digests and the new file is the only addition.

**Oracle**: The pre-check verdict plus the delivered additivity invariant, which is the repository's release rule and the reason the bump is `minor`.
**Evidence**: Exit 0, the changeset content, the additivity suite result, and the ordered gate-run record.

**Notes / Clarifications**:
- The earlier `patch` wording in AC-20/§16.2 was a spec defect; it is closed by spec v1.1 (`minor`). The delivery-order row that makes the changeset precede the first gate is proved here and in §3.4.

#### TC-GH418-040 - The aggregate battery and the CI job set are green

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-20, F-6, F-8, NFR-2, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `pnpm check`; `.github/workflows/ci.yml`
**Tags**: @gate, @ci

**Preconditions**:
- All preceding cases green.

**Steps**:
1. Run `pnpm check` and record the duration table.
2. Confirm the new invariant and the two new CI suites appear in the battery and in the `ts-invariants` / `ts-test` jobs.
3. Confirm the CI job set is unchanged (17 TS + 7 bash job ids, 24 in total) and every job green.

**Expected Outcome**:
- `pnpm check` exit 0; new steps present and green; the seat-binding and comparator suites ≤ 5 s each in the table.

**Oracle**: The aggregate exit code and the CI run.
**Evidence**: The duration table and the green CI link.

#### TC-GH418-041 - The aggregate step-count pins move together

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-9, F-6, RSK-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/gate-wiring-invariants.test.ts` (TC-GWIRE-002), `tests/gate/changeset-precheck-wiring.test.ts` (TC-CHGSET-055/057)
**Tags**: @gate, @ci, @negative

**Preconditions**:
- The invariant is in the chain once, after `prompt-conformance` (TC-GH418-014).

**Steps**:
1. In `gate-wiring-invariants.test.ts`, assert `scripts.check.split(" && ").length` equals the delivered step count: **18** (re-pinned from 17).
2. In `changeset-precheck-wiring.test.ts`, assert its own `steps.length` is **18**, `steps.indexOf(PRE_CHECK) === 3` is unchanged, and the pre-check still precedes `pnpm test`. Assert also the live `without` length pin (line 417): the chain minus `harness-seat-binding` was 16 entries and is now **17**, with `without.indexOf(PRE_CHECK) === 3` unchanged.
3. Assert that suite's source-text pin over `gate-wiring-invariants.test.ts` now expects `steps.length).toBe(18)` — it asserts the sibling's literal, so a one-sided count edit fails there by name.
4. Assert the same suite's source-text pins for `milestone-gate.test.ts` still expect `NAMED_CHECKS.length + 1`, `NAMED_CHECKS.length + 2`, and `allowlist-tripwire`.

**Expected Outcome**:
- Both step counts read 18 and the `without` list reads 17; the pre-check index stays 3 in the full chain and in the `without` list; `pnpm test` stays after it.
- Editing only one of the three counts fails the other suite's source assertion or the equality, naming the file and the literal.

**Oracle**: The delivered chain string split on `" && "` — 18 steps, 17 without the seat-binding member, with the invariant at 0-based index 15.
**Evidence**: `bun test tests/gate/gate-wiring-invariants.test.ts tests/gate/changeset-precheck-wiring.test.ts`.

#### TC-GH418-042 - The milestone-gate formula and indices are re-pinned

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-9, F-6, RSK-6
**Test Type(s)**: Unit (structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/milestone-gate.test.ts` (`TC-GATE-001`)
**Tags**: @backend, @gate, @negative

**Preconditions**:
- The delivered chain is the 18-step string from TC-GH418-014.

**Steps**:
1. Assert `parts.length` equals **18** and that the test's own formula (`NAMED_CHECKS.length + …`) evaluates to the same number — the formula gains exactly the one term for the inserted member.
2. Assert the indices that sit before the insertion point are unchanged: `parts[NAMED_CHECKS.length + 1]` is `allowlist-tripwire`, `memoryIndex === NAMED_CHECKS.length + 2`, `memoryIndex + 1…+6` are unchanged (`pnpm check:forbidden-literals`, `new-code-naming`, `pnpm check:vocabulary-prose`, `pnpm check:namespace-tree`, `id-prefix-register`, `harness-seat-binding`).
3. Assert `prompt-conformance`, `help-guide-coverage`, and `exports-parity` are still present by `some()` membership.
4. Control arm: re-split a synthetic chain with the member inserted **before** `check:memory` and assert the same index expressions no longer hold — the indices are load-bearing, not decorative.

**Expected Outcome**:
- Formula and literal agree at 18; every earlier index is stable; the control arm fails the index assertions, proving the insertion point is what keeps them stable.
- A one-sided edit to the formula or to a single index fails by name.

**Oracle**: The split chain and the formula the test states.
**Evidence**: `bun test tests/checks/milestone-gate.test.ts`.

#### TC-GH418-043 - The global uninstall removes the product's definitions by name from the plural destinations

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-24, F-9, NFR-11, DEC-12
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/uninstall.sh` (`remove_global_agents`, `remove_global_commands`); `scripts/.tests/test-uninstall.sh` (fixture directories near lines 159-160 and 378/402)
**Tags**: @bash, @installer

**Preconditions**:
- A scratch `OPENCODE_GLOBAL_DIR` with `agents/` holding the product's 25 agent files plus one non-product file (`my-notes.md`), and `commands/` holding the product's 20 command files plus one non-product file.
- Also the prior singular `agent/` and `command/` directories when present, each holding a copy of one product file and one non-product file: AC-24 requires both layouts, so this arm is not optional when those directories exist.

**Steps**:
1. Run the global uninstall against the scratch directory.
2. Assert exactly the product's 25 agent files are gone from `agents/` and the product's 20 command files from `commands/`, matched **by name** against the delivered definition list — never by a `*.md` glob.
3. Assert `agents/my-notes.md` and `commands/my-notes.md` survive byte-identical.
4. Assert that, when the prior singular `agent/` and `command/` directories are present, the product's same-named files are removed there too (DEC-12) and every non-product file in them survives. The suite must exercise both layouts, not only the plural one.
5. Assert nothing outside those names is removed, and that no `install status` or definitions-revision report is exercised or claimed by the script or its help text.
6. Run `bash scripts/.tests/test-uninstall.sh`; assert its fixtures point at `agents/` and `commands/` and the suite is green.

**Expected Outcome**:
- 25 + 20 product files removed by name; every non-product file untouched in both the plural and the prior singular directories.
- The suite is green on plural fixtures; the case claims no `install status` behaviour (#415 remains outstanding).

**Oracle**: The delivered definition name list (25 agents + 20 commands), not a directory glob.
**Evidence**: Before/after directory listings for both layouts and the `test-uninstall.sh` result.

## 6. Environments and Test Data

### 6.1 Environments

| Environment | Used by | Notes |
|---|---|---|
| Local checkout (base `ece89cdad`, branch `feat/GH-418/harness-current-file-format`) | All CI-visible cases | Bun + pnpm as pinned; no network in any gate |
| Reference host with `opencode v2.3.2` | TC-GH418-017, TC-GH418-018 | Not CI; the only place the harness loader runs |
| CI (`ubuntu-latest`) | TC-GH418-014, -015, -019..-022, -028..-032, -036, -039, -040 | Carries no harness binary |

### 6.2 Scratch Space and Isolation

- TypeScript cases create temp roots with `mkdtempSync(join(tmpdir(), "gh418-"))` and remove them in `finally`; Bash cases use `mktemp -d` with an `EXIT` trap.
- The live fixture creates its scratch project, scratch `HOME`, and scratch configuration root under the `--scratch` root (fixed POSIX default `/tmp`, independent of `TMPDIR`), never under the checkout. It asserts no ancestor `.opencode` is reachable and no ambient agent id appears, and it must not read the developer's global configuration or the checkout's own configuration (RSK-2).
- No network, no credentials, no customer data. The fixture's artifact contains only ids, modes, steps, the prefix/tail skeleton, and the declared block — never a secret pattern value beyond the rule text already committed.
- `tmp/tmpdir/` is the repository's approved temp root for gate artifacts; test scratch stays under the system temp dir unless a case needs the battery's timing file.

### 6.3 Fixtures

**`tests/fixtures/agent-permissions/roster.json`** — the pre-migration declaration golden (DM-3). Shape:

```json
{
  "schemaVersion": "agent-declaration-golden.v1",
  "capturedFrom": "ece89cdad",
  "capturedAt": "2026-12-03",
  "agents": [
    { "name": "reviewer", "mode": "all", "declares": true,
      "tools": [["read", true], ["glob", true], ["grep", true], ["write", true], ["edit", true], ["bash", true], ["webfetch", false], ["skill", false]],
      "permission": [],
      "expectedRules": [{ "action": "read", "resource": "*", "effect": "allow" }, "…"] }
  ],
  "commands": [
    { "name": "bootstrap", "agent": "bootstrapper", "subagent": false },
    { "name": "check", "agent": "coder", "subagent": true }
  ]
}
```

Rules for the fixture:

- Ordered arrays, never maps, for `tools`, `permission`, and `expectedRules` — JSON object key order is not a safe ordering oracle.
- All 25 agents present (mode for every one; `declares: true` for exactly 8); all 20 commands present.
- `capturedFrom` equals the base commit; a capture taken after the move leaves every `tools`/`permission` empty, which TC-GH418-009's non-vacuity arm rejects.
- `expectedRules` is the **fixture's declaration source** (DEC-11): the live comparator and the runner's `--mutate` arm compare the resolved block against this field, not against the file, so a mutation cannot move both sides. TC-GH418-005 gates the field by recomputing it from the golden's own V1 maps.
- The runner writes a synthetic `control.md` (mode `all`, no permissions) into the scratch project. Its resolved array is the oracle's frame: 4 default prefix rules (`*|*|allow`, `read|*.env|ask`, `read|*.env.*|ask`, `read|*.env.example|allow`) and 2 fixed tail rules (`browser|*|deny`, `skill|browser|deny`).
- Resources are normalized before comparison: the harness expands `~` in two `ceo-assistant` resources, so the runner rewrites the scratch `HOME` prefix back to `~`.
- The resolved id set is asserted as a subset of the golden's 25 ids plus the 7 built-ins (`build`, `compaction`, `explore`, `general`, `plan`, `summary`, `title`); the control id is excluded from the roster. No host-specific ambient id appears in the fixture or the artifact.
- The six sentinels are present: `edit allow` (three reviewers), `edit deny` (`image-generator`, `external-researcher`), `subagent external-researcher allow` (`ceo-assistant`), `github* allow` (`pr-manager`), `skill allow` (`toolsmith`).

**`pre-migration-body-hashes.json`** — the AC-21 manifest, committed to the change folder (evidence, not a gate):

```json
{ "commit": "ece89cdad", "algorithm": "sha256",
  "bodies": { "agents": { "reviewer": "SHA256 of the reviewer body" }, "commands": { "bootstrap": "SHA256 of the bootstrap body" } },
  "exceptions": ["agents/toolsmith.md", "commands/bootstrap.md", "agents/ceo.md"] }
```

**Reference-host evidence** — `reference-host-resolution.json` + `reference-host-resolution.md` in the change folder: the filtered 25-agent record (id, mode, hidden, steps, prefix/tail skeleton, declared block), harness version `v2.3.2`, run date, invocation, and the isolated roots.

### 6.4 Expected Output Bounds

| Case | Bound | How recorded |
|---|---|---|
| TC-GH418-017 live fixture | ≤ 120 s (NFR-6) | Timed run; recorded in §10, not asserted in a suite (a host-timing assertion would be flaky) |
| TC-GH418-010 invariant | ≤ 5 s (NFR-2) | Timed run; recorded |
| TC-GH418-019/020/021 comparator, TC-GH418-009 static test | ≤ 5 s each (NFR-7) | The battery's per-file duration table; recorded |
| TC-GH418-028 second build | Byte-identical, no time bound | Byte compare |

Bounds are recorded as evidence and reviewed at the quality-gate phase; they are not converted into CI assertions that would fail on a loaded runner.

## 7. Automation Plan and Implementation Mapping

| TC | Test file to create or update | Command | Status |
|---|---|---|---|
| TC-GH418-001..004 | `tests/checks/v1-frontmatter.test.ts`, `tests/checks/agent-declaration-surface.test.ts` (new) | `bun test tests/checks/v1-frontmatter.test.ts tests/checks/agent-declaration-surface.test.ts` | To Implement |
| TC-GH418-005..009 | `tests/checks/agent-declaration-surface.test.ts` (new); fixture `tests/fixtures/agent-permissions/roster.json` (new) | `bun test tests/checks/agent-declaration-surface.test.ts` | To Implement |
| TC-GH418-010..013 | `tests/checks/v1-frontmatter.test.ts` (new); `scripts/checks/v1-frontmatter.ts` (new) | `bun test tests/checks/v1-frontmatter.test.ts` | To Implement |
| TC-GH418-014 | the three exact-string copies (`tests/checks/{ci-checks,license-ci-binding,privacy-ci-wiring}.test.ts`), the cross-suite loop (`tests/gate/changeset-precheck-wiring.test.ts`), the invariant's own wiring block (`tests/checks/ci-wiring.test.ts`); `package.json`, `.github/workflows/ci.yml` (update); `tests/checks/id-prefix-register-binding.test.ts` (**nil delta** — declared, not edited) | see TC-014 | Existing – Update |
| TC-GH418-015 | `tests/checks/ci-checks.test.ts`, `tests/structure/ci-topology-pin.test.ts` (update); `tests/fixtures/pins/workflow-topology.json` (**no change** — job sets and triggers unchanged, no `checkNames` slot for a new suite) | `bun test tests/checks/ci-checks.test.ts tests/structure/ci-topology-pin.test.ts` + `bun run scripts/checks/ci-topology.ts` | Existing – Update |
| TC-GH418-016 | none (inspection) | see TC-016 | Manual Only |
| TC-GH418-017..018 | `scripts/checks/agent-resolution/fixture.ts` (new) | `bun run scripts/checks/agent-resolution/fixture.ts` | To Implement |
| TC-GH418-019..022 | `tests/checks/agent-resolution-fixture.test.ts` (new); `scripts/checks/agent-resolution/{compare,fixture}.ts` (new) | `bun test tests/checks/agent-resolution-fixture.test.ts` | To Implement |
| TC-GH418-023..026 | `scripts/.tests/test-install.sh` (update); `scripts/install.sh` (update) | `bash scripts/.tests/test-install.sh` | Existing – Update |
| TC-GH418-027 | none (inspection) | see TC-027 | Manual Only |
| TC-GH418-028 | `scripts/.tests/test-build-claude-plugin.sh` (update); `scripts/build-claude-plugin.sh` (update) | `bash scripts/.tests/test-build-claude-plugin.sh` | Existing – Update |
| TC-GH418-029 | `.github/workflows/ci.yml` job `verify-claude-build` (no change needed beyond the regenerated tree) | CI run | Existing – No Change |
| TC-GH418-030 | `scripts/checks/prompt-conformance.ts`, `tests/fixtures/prompt-inventory/lifecycle.json` (update); `tests/checks/prompt-conformance.test.ts`, `prompt-conformance-mutants.test.ts` (update) | `bun test tests/checks/prompt-conformance.test.ts tests/checks/prompt-conformance-mutants.test.ts` | Existing – Update |
| TC-GH418-031 | `scripts/checks/vocabulary-prose.ts` (update); `tests/checks/vocabulary-prose.test.ts` (update) | `bun test tests/checks/vocabulary-prose.test.ts` | Existing – Update |
| TC-GH418-032 | `scripts/checks/harness-seat-binding.ts` (update); `tests/checks/harness-seat-binding-invariant.test.ts`, `tests/structure/harness-seat-binding-roster.test.ts` (update) | `bun test tests/checks/harness-seat-binding-invariant.test.ts tests/structure/harness-seat-binding-roster.test.ts` | Existing – Update |
| TC-GH418-033 | `packages/cli/src/production.ts` (update); `tests/structure/harness-seat-binding-roster.test.ts`, `tests/behaviour/seat-binding-admission.test.ts` (update) | `bun test tests/structure/harness-seat-binding-roster.test.ts tests/behaviour/seat-binding-admission.test.ts` | Existing – Update |
| TC-GH418-034 | none (inspection) | see TC-034 | Manual Only |
| TC-GH418-035 | docs (phase 7), including the four plan-declared pages (`feature-monorepo-scaffold-toolchain.md`, `feature-quality-gates-and-pr.md`, `doc/overview/glossary.md`, `test-spec-autonomous-delivery.md`) | see TC-035 | Manual Only |
| TC-GH418-036 | `tests/checks/agent-declaration-surface.test.ts` (new) | `bun test tests/checks/agent-declaration-surface.test.ts` | To Implement |
| TC-GH418-037 | change-folder manifest (three body exceptions) + evidence | see TC-037 | Manual Only |
| TC-GH418-038 | `tests/structure/harness-seat-binding-config.test.ts` (update — one literal in the `checkoutAgents` helper) + inspection | `bun test tests/structure/harness-seat-binding-config.test.ts` | Existing – Update |
| TC-GH418-039 | one new `.changeset/*.md` file (new); existing pre-check and additivity suites | `bun run scripts/checks/changeset-precheck.ts` + `bun test tests/checks/changeset-precheck.test.ts tests/structure/changeset-additivity.test.ts` | Existing – Update |
| TC-GH418-040 | none (aggregate) | `pnpm check` + CI | Existing – No Change |
| TC-GH418-041 | `tests/gate/gate-wiring-invariants.test.ts`, `tests/gate/changeset-precheck-wiring.test.ts` (update) | `bun test tests/gate/gate-wiring-invariants.test.ts tests/gate/changeset-precheck-wiring.test.ts` | Existing – Update |
| TC-GH418-042 | `tests/checks/milestone-gate.test.ts` (update) | `bun test tests/checks/milestone-gate.test.ts` | Existing – Update |
| TC-GH418-043 | `scripts/uninstall.sh` (update: plural destinations from `remove_global_agents`/`remove_global_commands`), `scripts/.tests/test-uninstall.sh` (update: plural fixtures and the by-name assertions) | `bash scripts/.tests/test-uninstall.sh` | Existing – Update |

Additional updates this plan expects but does not own as a scenario (they are forced by the path move and must be green before TC-040): `tests/checks/agent-role-conformance.test.ts`, `tests/checks/changeset-classification.test.ts`, `tests/checks/changeset-lifecycle-guidance.test.ts`, `scripts/.tests/test-{ceo-loop,deliver-ticket-result-tuples,deliver-ticket-result-tuples-modes,inception-doc-consistency,hook-regression}.sh`, `scripts/.tests/test-add-header-location.sh` (default-path assertion), `scripts/add-header-location.sh`, `scripts/ceo-loop.sh`, `scripts/spec-coverage-snapshot.sh`, and the remaining `tests/**` path references.

### 7.1 Negative and Mutation Control Register

Every new gate has a control that fails by name, not by count:

| Gate | Control | Expected failure text |
|---|---|---|
| `scripts/checks/v1-frontmatter.ts` | TC-GH418-011 (one agent key + one command key), TC-GH418-012 (absent/empty root, legacy dir), TC-GH418-013 (per-key table) | `definition.frontmatter.v1-key: PATH:LINE: KEY is a V1 frontmatter key; convert the file wholly to V2` / `definition.layout` / `v1-frontmatter: N violation(s)` |
| `tests/checks/agent-declaration-surface.test.ts` | TC-GH418-009 (removed rule; removed golden entry; extra golden entry; six sentinels removed one at a time) | names the agent and the missing/extra rule or entry |
| `scripts/checks/agent-resolution/compare.ts` | TC-GH418-019 (six distinct: removed rule, V1-fields-ignored skeleton, dropped file, **ambient id**, changed mode, changed body), TC-GH418-020 (N=0 equals the control — the passing corner), TC-GH418-021 (the removed-rule arm, detailed) | names the agent and the delta, using `effect` vocabulary; an id outside the closed set is reported as an isolation leak |
| `scripts/checks/agent-resolution/fixture.ts` | TC-GH418-018 (`--mutate` removed rule; mixed-format arm (a) V1 `tools` + V2 key resolves and fails on the declared block; mixed-format arm (b) singular `permission:` array is dropped and fails on the roster; missing binary; `--allow-skip`; forced infrastructure failure; non-matching `--mutate` target) | agent + rule at exit 1 on the declared block; missing roster agent at exit 1; `agent-resolution: harness binary not found` at exit 2; a named infrastructure message at exit 3, including a `--mutate` target that matches no rule |
| `scripts/install.sh` | TC-GH418-026 (prior singular entry and unrelated plural entry survive) | non-empty destination diff |
| `scripts/uninstall.sh` | TC-GH418-043 (25 + 20 product files removed by name; non-product files survive in both layouts), TC-GH418-034 (every singular reference is a removal target inside the two removal loops, never a source read) | a non-product file missing or a product file surviving fails by name; a singular reference outside a removal loop, or used as an input path, fails by line |
| Aggregate chain count/index pins | TC-GH418-041 (one-sided `steps.length` edit, or a `without` length left at 16), TC-GH418-042 (one-sided formula or index edit, plus a synthetic insertion before `check:memory`) | the sibling suite's source assertion names the file and the literal; `steps.length`, `without` length (16 vs 17), `parts.length`, and `memoryIndex` mismatch by name |
| Path sweep | TC-GH418-034 steps 3-4: the four carve-out classes (historical/reported, detectors, uninstaller removal targets, install-suite fixtures) and the removal-target shape | a hit outside the classes, or a singular reference used as an input path, fails by line |
| Prompt / vocabulary / seat binding | TC-GH418-030..032 (absent or empty root) | the scan's own root finding / `nothing-examined` |

### 7.2 Ordering Evidence in the Change Folder

The change folder carries, in order: `pre-migration-body-hashes.json` (captured before the move), the golden's `capturedFrom`, the fixture's `reference-host-resolution.{json,md}` (after the conversion), and the first-gate record. TC-GH418-005, -037, -017, and -039 read them; TC-GH418-028 proves the plugin regeneration followed the source move.

### 7.3 Not Covered in CI

| Case | Why not in CI | Where it runs instead |
|---|---|---|
| TC-GH418-017 (live resolution) | CI carries no `opencode` binary and the fixture is a reference-host acceptance step (spec §5.1.7, OQ-1) | Reference host, artifact recorded in the change folder |
| TC-GH418-018 (exit contract + removed-rule mutation) | Requires the harness binary; the missing-binary arm is meaningless without a real `PATH` | Reference host |
| TC-GH418-016, -027, -034, -035, -037 | Inspection cases over docs, labels, and a one-time pre/post body diff; no executable oracle exists that would not become a stale permanent pin | Recorded command outputs in the change folder |
| TC-GH418-029 (freshness) | The freshness result is the CI job itself | CI `verify-claude-build` |
| TC-GH418-040 (full battery) | The battery is the gate, not a case inside it | `pnpm check` + CI |

The CI-visible half of the permission proof is TC-GH418-005/009 (static) and TC-GH418-019..021 (comparator); the harness-loading half is reference-host-only by design, and the residual is stated in the spec (§21) rather than hidden.

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

| Risk | Effect on this plan | Mitigation |
|---|---|---|
| Golden captured after the move (ordering, §3.4) | Every recompute would trivially pass on empty maps | TC-GH418-005 asserts `capturedFrom` and non-empty `tools`; TC-GH418-009 fails an empty sentinel set |
| A pin is missed while adding the chain member (RSK-6) | CI fails visibly, but a late discovery costs a round trip: the surface is larger than the chain string | TC-GH418-014 (three exact-string copies + cross-suite loop + `ci-wiring`), TC-GH418-041 (both `steps.length` pins and the sibling source assertion), TC-GH418-042 (formula and indices) |
| An ambient configuration shadows the fixture (RSK-2) | The live run proves the wrong tree | TC-GH418-017 asserts isolation and ambient-id absence; the recorded invocation is the reproducible evidence |
| `image-generator` widened to `allow` during review (RSK-7) | Security regression that a golden edit would hide | TC-GH418-007 pins the observed effect; the golden is a review surface |
| A stale singular path survives in prose (RSK-8) | A gate silently scans nothing | TC-GH418-012, -030..-032 non-vacuity arms plus TC-GH418-034 |
| Timing bounds flake on a loaded runner | False red | Bounds are recorded evidence, not assertions (§6.4) |
| Existing suites read `origin/main-tools` (`license-ci-binding`, `privacy-ci-wiring`) | They fail in a checkout without the base ref | Run them after `git fetch origin main-tools`; noted in §8.3 |

### 8.2 Assumptions

- The supported harness is `opencode v2.3.2`; `debug agents` exposes `steps`, and reports `null` when undeclared (A-1, spec Appendix E).
- The 2026-12-02 inventory is the delivered baseline: 25 agents, 20 commands, 8 declaration-bearing agents, 13 background-delegation commands (A-2).
- The base commit is `ece89cdad`; the golden and the body-hash manifest are captured from it (A-5, §18).
- `.changeset/config.json` still fixes the five packages at one bump level (A-6).
- No other in-flight change edits the same definition files (A-7).
- `bun test` with a path argument and `bash` on a `scripts/.tests/test-*.sh` file are the accepted runners; no new runner is introduced.
- On the reference host, `opencode --standalone debug agents` exits 0 with no stderr and no surviving process when `HOME`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME`, `XDG_CACHE_HOME`, and `OPENCODE_DB` point into the scratch root and the project sits under the system temp dir (verified 2026-12-03, `v2.3.2`).
- The harness resolves a native-V2 agent as 4 default prefix rules, the agent's declared rules in order, then 2 fixed tail rules; a declaration-free agent resolves exactly the 6 prefix+tail rules (verified 2026-12-03).
- The two mixed-format behaviours are distinct: a file that keeps V1 `tools` beside a V2 key is read as V2, its V1 fields are ignored, and the agent still resolves with the 6-rule skeleton (so the fixture fails on the declared block); a singular `permission:` key holding an array drops the whole file with exit 0 and only a log WARN (so the fixture fails on the roster). TC-GH418-018 reproduces both, together with exit 3 for a `--mutate` target that matches no rule, instead of trusting the log.

### 8.3 Open Questions and Spec Observations

| ID | Item | Status / default |
|---|---|---|
| TQ-1 | §16.1 binds the 20-command inventory to no committed oracle. This plan extends `tests/fixtures/agent-permissions/roster.json` with a `commands` section so AC-1/AC-3 have a pre-move oracle. | Resolved by this plan; the delivery plan may split it into a sibling fixture without changing the assertions |
| TQ-2 (closed) | §16.1's `workflow-topology.json` row. The pin has **no `checkNames` slot for a new suite** — it pins only `tests/checks/ci-checks.test.ts` and `tests/checks/conformance-workflow.test.ts` — and the change adds a step inside the existing `ts-invariants` job, so the workflow file set, job sets, and triggers are unchanged. | No pin edit is expected. TC-GH418-015 asserts it byte-unchanged; if delivery adds a new `describe`/`test` to `ci-checks.test.ts`, that file's pinned name array moves in the same edit, and TC-GH418-015 detects the mismatch by file |
| TQ-3 (closed) | AC-16's "scans the 45 definition files" is not observable in the check's stdout (it prints its 7 inventory prompts). | Closed by design: TC-GH418-030 proves coverage with a visited-file-set assertion inside the test, and explicitly does **not** parse the check's success line |
| TQ-4 | `tests/checks/license-ci-binding.test.ts` and `privacy-ci-wiring.test.ts` assert against `origin/main-tools...HEAD`, which testing-strategy §"Invariant-test authoring" restricts; the spec nonetheless names both as pins this change must touch. | Pre-existing anchor note, unchanged: this change moves only the exact-string delta and requires a fetched base. Removing the diff-based arms is a separate change |
| TQ-5 (closed) | §16.1 listed `doc/spec/features/feature-bootstrapper.md` twice (required page and "path references only"). | Closed by spec v1.1: one row remains, the required page, keeping the `subtask: false` → `subagent: false` note. TC-GH418-035 applies it |
| TQ-6 (closed) | "45 generated files" vs the delivered tree. | Closed: `.ados-claude/` holds **46** files (25 agents + 20 skills + `.claude-plugin/plugin.json`). TC-GH418-028/029 assert 46, and a 45-file expectation fails by count |
| TQ-7 (closed) | AC-20/§16.2 originally required a **`patch`** changeset; `tests/structure/changeset-additivity.test.ts` (TC-SYNC-011) requires every added changeset at **`minor`** and fails `patch` with `changeset.bump.not-minor`. | **Closed by spec v1.1: `minor`.** TC-GH418-039 asserts the five packages at `minor`, alongside the delivered additivity invariant |
| TQ-8 (reported, not declared) | `doc/inception/analysis/phase-5-framework-verification.md` (a relative link that will not resolve after the move) and `doc/planning/concepts/structured-change-artifacts/**` (the singular path) carry stale references but sit outside `@doc-syncer`'s set and outside spec §16.1. | Reported in the change folder, never fixed here unless `@pm` declares them; a hit is recorded as a follow-up, not a gate failure |
| OQ-1 (spec) | Should the live fixture ever run in CI, and with which pinned binary? | Deferred; this plan keeps it reference-host-only |

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.0 | 2026-12-03 | test-plan-writer | Initial plan: 40 cases, 23/23 AC coverage, three-way permission proof, delivery-order evidence, negative-control register |
| 1.1 | 2026-12-03 | test-plan-writer | Aligned to spec v1.1: the changeset is `minor` (TQ-7 closed); added TC-041/042 for the step-count and formula/index pins and extended TC-014 to the invariant's own `ci-wiring` block; AC-16 coverage is a visited-file-set assertion, not stdout parsing; `.ados-claude` is 46 files; TQ-2/3/5/6 closed |
| 1.2 | 2026-12-03 | test-plan-writer | Aligned to the delivery plan's findings: AC-21's third body exception (`ceo.md`'s two protected-path literals) makes 42/45 bodies identical; `harness-seat-binding-config.test.ts` is an update (its `checkoutAgents` helper literal), not a no-change; TC-041 gains the live `without` length pin (16→17); TC-014 records `id-prefix-register-binding` as a declared nil delta and the topology pin as no edit; TC-035 covers the four plan-declared count/path pages; §8.3 records the reported-not-declared inception/planning pages |
| 1.3 | 2026-12-03 | test-plan-writer | DoR iteration-1 findings closed against spec v1.3 (24 ACs): TC-017 rewritten to the control-block oracle (4-rule prefix, declared block, 2-rule fixed tail, `~` normalization, subset of roster + 7 built-ins); TC-018 golden-anchored `--mutate` plus exit 3; TC-019/020/021 restated as six failures + one passing corner with `effect` vocabulary; TC-005 gates the golden's `expectedRules`; TC-014's nil delta is an executable `git diff --exit-code ece89cdad` line; TC-034 sweeps the installed `opencode/agent` and `opencode/command` form and the uninstaller pair; TC-035 adds the `duplicate-directory condition` phrase and the reference-host cleanup; TC-043 (AC-24) adds the uninstaller case |
| 1.4 | 2026-12-03 | test-plan-writer | DoR iteration-2 corrections: TC-034 asserts the uninstaller's removal-target shape (by-name loops over the two file lists, suite fixture allowed) under the AC-16 carve-out; TC-018 splits the mixed-format arm into V1-fields-ignored (declared block, exit 1) and dropped-file (roster, exit 1) and adds exit 3 for a non-matching `--mutate` target; TC-017 uses `--scratch`/fixed `/tmp`, rejects an in-repository or ancestor-`.opencode` root with exit 3, unsets `TMPDIR`, adds the post-run process check and the definition-body oracle; TC-019/020/021 restated as six distinct arms plus the N=0 corner, the ambient-id arm added, the implementation-shape assertion dropped; NFR-11 traced to TC-043; TC-035 reduced to the `duplicate-directory condition` adopter-facing phrase; the §2 AC range, the `without` line number, `hidden`-absent-as-false, `control.md` ownership, and the `permission tail` wording corrected |
| 1.5 | 2026-12-03 | test-plan-writer | DoR iteration-3 corrections: TC-034 step 3 admits the four carve-out classes (historical/reported, detector pair, uninstaller removal targets, `test-install.sh` singular-layout fixtures) and the Expected Outcome reads "zero hits outside the carve-out carriers"; TC-018 arm (a) builds from the base V1 `reviewer.md` at `ece89cdad`; §6.2 places the live fixture under `--scratch`, never `TMPDIR`; TC-019 names all four comparator inputs; the §7.1 fixture row and §8.2 name both mixed-format arms and the non-matching `--mutate` exit 3; §1 tracks the current spec revision; TC-035 scopes the installed-global grep to the installer destination sentence; TC-043 requires both uninstall layouts; TC-017's process check excludes the runner's own tree |
| 1.6 | 2026-12-03 | pm | Code-review iteration-1 corrections: TC-025 states the plural global destinations only and the absence of any local definition destination; the §10 rows for TC-005 (golden `expectedRules` recompute gated in CI), TC-009 (file enumeration and command binding), TC-013 (quoted and flow spellings, unparseable block) and TC-018/022 (malformed and empty golden, `--mutate` flag stop, duplicate id, missing body, import allow-list) state what the suites assert. |

## 10. Test Execution Log

Populated during delivery. One row per case; `Result` is `Pass`, `Fail`, `Skip`, or `Not run`, with the command and a one-line note.

| TC ID | Run Date | Result | Notes |
|---|---|---|---|
| TC-GH418-001 | 2026-12-03 | Pass | `bun test tests/checks/v1-frontmatter.test.ts` — 25 agent and 20 command basenames, singular dirs absent |
| TC-GH418-002 | 2026-12-03 | Pass | same suite — 13 `subagent` (12 true, `bootstrap` false), 19 `agent` |
| TC-GH418-003 | 2026-12-03 | Pass | same suite — no file sets `name` |
| TC-GH418-004 | 2026-12-03 | Pass | `bun test tests/checks/agent-declaration-surface.test.ts` — no sampling key, no commented sibling, no `request`, `steps: 150` once |
| TC-GH418-005 | 2026-12-03 | Pass | same suite — `capturedFrom: ece89cdad`, 8 declaring, 114 rules; every golden `expectedRules` equals the recompute of its own `tools`/`permission` maps in CI; every agent file and every command equals the golden |
| TC-GH418-006 | 2026-12-03 | Pass | same suite — `bash`→`shell`, `task`→`subagent`, write/patch collapse, first position/last effect |
| TC-GH418-007 | 2026-12-03 | Pass | same suite — `image-generator` one `edit deny`; `ceo-assistant` order; no deny reads allow |
| TC-GH418-008 | 2026-12-03 | Pass | same suite — a removed rule fails by agent and rule on a copied tree |
| TC-GH418-009 | 2026-12-03 | Pass | same suite — the validator enumerates the files, so an orphaned file and a missing file both fail by name; a mutated command `agent`/`subagent` fails by name; each of the eight sentinels fails by name |
| TC-GH418-010 | 2026-12-03 | Pass | `bun run scripts/checks/v1-frontmatter.ts` — 45 files, 0 violations, two runs identical, < 5 s |
| TC-GH418-011 | 2026-12-03 | Pass | same suite — two injected keys, message shape, `v1-frontmatter: 2 violation(s)`, exit 1 |
| TC-GH418-012 | 2026-12-03 | Pass | same suite — six layout arms |
| TC-GH418-013 | 2026-12-03 | Pass | same suite — 14 closed keys, 7 negative controls, quoted bare/double/single spellings, a flow mapping, YAML merge-key (`<<`) spellings of a V1 key and of a V2 `permissions` list detected exactly as the harness expands them, an untouched control clean, an unparseable block is a layout finding |
| TC-GH418-014 | 2026-12-03 | Pass | `bun test tests/checks/ci-checks.test.ts tests/checks/ci-wiring.test.ts tests/gate/*` — 18 steps, index 15, CI step, nil delta |
| TC-GH418-015 | 2026-12-03 | Pass | `bun test tests/structure/ci-topology-pin.test.ts`; `workflow-topology.json` byte-identical to `ece89cdad` |
| TC-GH418-016 | 2026-12-03 | Pass | `git diff --exit-code ece89cdad -- packages/core/src/contracts/error-table.ts`; labels only in the check and its test |
| TC-GH418-017 | 2026-12-03 | Pass | `TMPDIR=/tmp bun run scripts/checks/agent-resolution/fixture.ts` — exit 0, harness v2.3.2, 2.4 s, 33 resolved / 25 golden / 8 declaring |
| TC-GH418-018 | 2026-12-03 | Pass | reference host — 3 (both refusals), 0, 1 (mutation), 3 (non-matching), 1 (3a), 1 (3b), 2, 0 (`--allow-skip`), 3 (malformed and empty golden, one line, no stack), 3 (a captured roster with one malformed element appended, naming the element), `--mutate` stops at the first flag, a duplicated id is named |
| TC-GH418-019 | 2026-12-03 | Pass | `bun test tests/checks/agent-resolution-fixture.test.ts` — arm 1 removed rule, arm 3 dropped file |
| TC-GH418-020 | 2026-12-03 | Pass | same suite — arm 2 V1-fields-ignored, arm 4 ambient id |
| TC-GH418-021 | 2026-12-03 | Pass | same suite — arm 5 changed mode |
| TC-GH418-022 | 2026-12-03 | Pass | same suite — arm 6 changed body, a missing copied body is a finding, the `N = 0` corner carries a system and a body, the import allow-list is empty, the extraction sees `export … from`, `export * from`, bare/indented `import` and `import(...)` in four arms, and the subdirectory stays outside the gates |
| TC-GH418-023 | 2026-12-03 | Pass | `bash scripts/.tests/test-install.sh` — 64/64; plural destinations, copy by name |
| TC-GH418-024 | 2026-12-03 | Pass | same suite — both detections resolve plural; the singular-only layout refused with exit 3 |
| TC-GH418-025 | 2026-12-03 | Pass | same suite — the two plural global destination strings, no local destination row, no singular one |
| TC-GH418-026 | 2026-12-03 | Pass | same suite — unrelated `agents/` and prior singular `agent/` entries survive byte-identical |
| TC-GH418-027 | 2026-12-03 | Pass | install-status claim oracle over the change folder and the changeset — `files=4 problems=0` |
| TC-GH418-028 | 2026-12-03 | Pass | `bash scripts/.tests/test-build-claude-plugin.sh` — green in full, including `test_committed_plugin_matches_fresh_build` |
| TC-GH418-029 | 2026-12-03 | Skip | local half Pass (46 files, byte-identical second build); the `verify-claude-build` CI verdict is post-merge evidence |
| TC-GH418-030 | 2026-12-03 | Pass | `bun run scripts/checks/prompt-conformance.ts` + suite — 25 + 20 visited, absent/empty root is `root.empty` |
| TC-GH418-031 | 2026-12-03 | Pass | `bun run scripts/checks/vocabulary-prose.ts` + suite — plural governed roots, removed root fails |
| TC-GH418-032 | 2026-12-03 | Pass | `bun run scripts/checks/harness-seat-binding.ts` + suites — 25 roster, absent/empty root is `nothing-examined` |
| TC-GH418-033 | 2026-12-03 | Pass | `packages/cli/src/production.ts` composes `.opencode/agents`; roster 25; empty-source arm kept |
| TC-GH418-034 | 2026-12-03 | Pass | widened sweep over `packages scripts tests .github .ai` — no match outside the three carve-out classes |
| TC-GH418-035 | 2026-12-03 | Pass | both halves delivered: the phase-7 doc-sync reconciliation and the phase-8/9/10 corrections (`feature-install-lifecycle.md` brand-literal removal and global-destination wording, `feature-agents-and-commands.md` detection scope and copied-body comparison) leave no stale phrase and every required phrase present; `doc-conformance` 66/66 and `forbidden-literals` 7/7 classes green |
| TC-GH418-036 | 2026-12-03 | Pass | `tests/checks/agent-declaration-surface.test.ts` — toolsmith body arms |
| TC-GH418-037 | 2026-12-03 | Pass | phase-2 body one-off against `pre-migration-body-hashes.json` — 42/45 identical, the three exceptions exact |
| TC-GH418-038 | 2026-12-03 | Pass | `.opencode/opencode.jsonc`, `harness.ts`, `workflow-topology.json`, `.changeset/config.json`, `pnpm-lock.yaml` byte-identical; 25 `{env:...}`; no variant |
| TC-GH418-039 | 2026-12-03 | Pass | `bun run scripts/checks/changeset-precheck.ts` `satisfied`; additivity and pre-check suites |
| TC-GH418-040 | 2026-12-03 | Pass | lifecycle `quality_gates` at `514a66c7d`: `pnpm check` exit 0 in 26m40s — `14277 pass, 4 skip, 0 fail` across 1681 files, plus lint/format/typecheck and all 18 static members green; the CI job set is post-merge evidence |
| TC-GH418-041 | 2026-12-03 | Pass | `tests/gate/*` and `tests/checks/ci-checks.test.ts` — the count and `without` pins moved by the exact delta |
| TC-GH418-042 | 2026-12-03 | Pass | `tests/checks/milestone-gate.test.ts` — formula gains one term; the control arm fails on a synthetic insertion |
| TC-GH418-043 | 2026-12-03 | Pass | `bash scripts/.tests/test-uninstall.sh` — 37/37, both layouts, a non-product file survives in every directory |

Review-remediation arms added to existing cases (plan phases 8–10; no new case ids): TC-013 gains the quote-tolerant parsed-key path, the YAML merge-key (`<<`) spellings and the unparseable-block arms; TC-005 gains the golden-against-its-own-V1-maps equality and the orphan-file and command-binding arms; TC-018 gains the malformed/empty-golden exit-3 arms and the fail-closed roster/rule parsers; TC-022 gains the import-specifier extraction arms and the missing-body arm; TC-010's wall-clock bound is measured by the battery duration table. Each arm is the single red test when its fix is removed on a copied tree.
