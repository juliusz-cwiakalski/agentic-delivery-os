---
id: chg-GH-423-test-plan
status: Proposed
created: 2026-12-02
last_updated: 2026-12-02
owners: ["Juliusz Ćwiąkalski"]
service: "the repository release-integrity gate: the release suite's exactly-one-changeset rule, the fast changeset pre-check, and the gate battery that runs before the aggregate check completes"
labels: [gate, release, changesets, testing, lifecycle, m4]
version_impact: minor
summary: "Prove that the release gate classifies a delivery by its changed paths rather than by the presence of a changeset, that a missing changeset fails in under a second before any battery spawn, that the docs-only escape still passes, that the two wired surfaces stop before the test process, and that the lifecycle surfaces state the add-the-changeset-first order."
links:
  change_spec: ./chg-GH-423-spec.md
  implementation_plan: ./chg-GH-423-plan.yaml
  testing_strategy: .ai/rules/testing-strategy.md
---

# Test Plan - M4-S52: the release gate distinguishes a docs-only delivery from a missing changeset

## 1. Scope and Objectives

This plan protects four behaviours the change delivers: (1) a path-classification
contract whose default is "requires a changeset", so a release-affecting delivery can
never be exempted by accident; (2) a fast pre-check that names a missing changeset, its
count, a bounded path list and the remedy, and fails in under a second; (3) two wiring
points that keep the ~28-minute battery from starting when the changeset is missing, with
zero test spawns and an unchanged verdict when it is present; and (4) the lifecycle
surfaces that tell a lane to add its changeset before its first gate run.

The integrity risks this plan is built around are asymmetric and they pull in opposite
directions:

- **A false documentation-only pass** (a delivery that edits `packages/`, `scripts/`,
  `.opencode/**`, `.ai/rules/**`, `tests/**` or root configuration and is reported as
  needing no changeset) is the defect being removed. It is tested by an exhaustive
  boundary table, an unknown-path case, deletion and rename cases, and mutation probes
  that try to make the classifier exempt a path it must not exempt.
- **A false failure on a documentation-only delivery** erodes trust in the gate as surely
  as a false pass. It is tested by a positive fixture for every declared class, including
  testkit-only and `.changeset`-only.

A third risk is novel for this repository: the pre-check's verdict depends on git state,
so tests that classify against the live branch would be neither hermetic nor stable. The
plan therefore requires the classification to be expressible as a pure function over an
explicit changed-path set and an added-changeset set, and confines every live-tree read to
one read-only case whose outcome is not assumed.

### 1.1 In Scope

- The classification core (`DM-1`, `DM-2`): the five documentation-only classes, the
  default-requires rule, and its mutation resistance.
- The pre-check executable (`DM-3`): the three-way exit contract, the bounded message, the
  latency contract, determinism and hermeticity, and the base anchor (`DM-4`).
- The release suite's adoption of the shared classification (`F-5`), and the boundary
  between the pre-check's presence rule and the suite's shape rule.
- The two wiring points (`F-3`), including the deterministic observation that no test
  process is spawned, and the six aggregate assertion groups across five suites that this
  change must re-pin.
- The lifecycle guidance on the four declared surfaces plus their generated Claude
  counterparts (`F-4`).
- This change's own release metadata (`F-6`, `NFR-10`).

### 1.2 Out of Scope & Known Gaps

| Item | Why it is not automated here |
|---|---|
| The real `pnpm test` step executing inside the real aggregate chain on a missing changeset | Executing the delivered `check` chain would run the whole battery; the chain case proves ordering structurally and `&&` stop-semantics by execution (TC-CHGSET-055/056), while the runner itself is proven not to spawn (TC-CHGSET-050/054). The end-to-end aggregate run is recorded as a delivery-time obligation in §10. |
| "Under one second on the reference host" as a host-representativeness claim | The case measures the pre-check child process on the **developer/lane host that runs the battery** (the reference host defined in TC-CHGSET-028) and enforces the 1 000 ms bound there; a CI failure is re-measured on that host and escalated as a host finding, never absorbed into a wider bound. That the host is representative of a developer host is spec assumption A-4, not an assertion. See §8.2 TA-1 and §8.3 OQ-4. |
| A live CI read proving `ts-aggregate` behaved on a real PR | Not automatable inside the battery. TC-CHGSET-058 asserts the workflow preconditions (unchanged job set, base fetched) that make the CI wiring reachable; the post-merge CI verdict is a review-time obligation (§10). |
| Changesets versioning/publish behaviour | `NG-1`: the fixed group, its membership and the minor policy are unchanged; the existing `changesets-group` case inside the release suite stays as delivered. |
| `@runner` as a guidance surface | `DEC-5` declares `@runner` is not a guidance home; no case asserts wording there. |
| A durable TDR for the boundary (`DEC-6`) | A decision record, not a testable behaviour; its identifier is re-read at delivery-planning. |

Three gaps recorded when this plan was first authored — rename/deletion semantics, the
path-order clause lacking an AC, and the Appendix A path error — were resolved by **spec
revision 1.1**; the fourth (the pm-notes AC count) is closed. No item in this plan remains
blocked by a spec gap; §8.3 records each resolution so the DoR gate can verify it.

## 2. References

| Reference | Use in this plan |
|---|---|
| [`chg-GH-423-spec.md`](./chg-GH-423-spec.md) | Authoritative source of `F-1`…`F-6`, `AC-F1-1`…`AC-F5-1`, `NFR-1`…`NFR-10`, `DM-1`…`DM-4`, `DEC-1`…`DEC-6`, `RSK-1`…`RSK-9`, `A-1`…`A-8`. |
| [`.ai/rules/testing-strategy.md`](../../../../.ai/rules/testing-strategy.md) | Test layers, module→suite mapping, `bun:test` authoring, invariant-test rules (no moving-base assertions in permanent suites), affected-map semantics. |
| [`.ai/rules/typescript.md`](../../../../.ai/rules/typescript.md) | Strict TS, purity/ports, error contract, `bun:test` authoring. |
| `tests/checks/privacy-release.test.ts` | The delivered release suite; exports `parseChangeset`, `validateChangeset`, `preExistingViolations`. Its TC-RELEASE-001 escape is at lines 136–147 and the assertion being replaced at line 145. |
| `tests/checks/privacy-support.ts` | The hermetic-repo precedent: `mkdtemp` + `git init` + synthetic commits, `snapshotTree`, `gitStatus`, `makeMutantCheck`, `mutateArrowFunction`. |
| `tests/gate/battery-durations-run.test.ts` | The runner's injectable `ChildRunner` seam and its recording pattern (`calls`), plus the "no case spawns a real test run" discipline. |
| `tests/gate/gate-wiring-invariants.test.ts` | Aggregate pin: 16 steps (line 117), `steps.slice(0, NAMED_CHECKS.length)` equals the named checks (line 118), aggregate must not contain `scripts/gate/` (line 119); and TC-GWIRE-005's import pin (lines 279–290) whose `sorted(nonBuiltin)).toEqual(["yaml"])` at line 283 keeps the runner from importing the pre-check. |
| `tests/checks/privacy-ci-wiring.test.ts` | `AGGREGATE` literal (line 29) and the `TEST_SCRIPT` pin (line 34). |
| `tests/checks/ci-checks.test.ts` | The main aggregate literal (lines 705–707) **and** the GH-422 seat-binding block (lines 841–878), whose `without` list at lines 861–877 is an exact 15-step enumeration of the chain minus that member — it breaks when any step is inserted. Step-position assertions for other chain members at lines 829–838 and 851–859. |
| `tests/checks/license-ci-binding.test.ts` | `PINNED_CHECK` literal (line 21). |
| `tests/checks/milestone-gate.test.ts` | TC-GATE-001 (lines 30–67): the first-five slice (lines 34–38), `parts[NAMED_CHECKS.length]` = the allowlist tripwire (line 41), `memoryIndex === NAMED_CHECKS.length + 1` (line 43), the six `memoryIndex + n` member assertions (lines 44, 48, 49, 50, 55, 56 — they follow the shifted index and need no edit), and `parts.length === 16` (line 66). |
| `tests/checks/id-prefix-register-binding.test.ts` | Order-only aggregate assertion (named checks in order) — must stay satisfied by the new step. |
| `scripts/checks/script-surface.ts` | Five named checks in order; rejects alternate aggregates and bypass constructs. |
| `scripts/checks/ci-topology.ts` | Lines 341–355 scan the **top-level** `scripts/checks/*.ts` entries and fail any basename that is not a substring of `package.json` or a workflow file; directory entries are skipped. This is why the classification core lives at `scripts/checks/changeset/classification.ts` and only the aggregate-invoked `scripts/checks/changeset-precheck.ts` sits at the top level. |
| `scripts/checks/changeset/classification.ts` | The classification core under test (`classifyChangedPaths`, the DOC-1…DOC-5 table, `BASE_ANCHOR`-style shared anchor); never invoked by the aggregate, hence the subdirectory. |
| `scripts/checks/id-prefix/register-loader.ts` | The delivered precedent for a `scripts/checks/<area>/` subdirectory module that the topology scan skips. |
| `scripts/checks/changesets-group.ts` | The delivered fixed-group authority (`FIXED_GROUP`, testkit exclusion, private-package flags). |
| `scripts/gate/battery-durations.ts` | `runBattery` pre-spawn refusals, `ChildRunner`, `RunOptions`, `PRE_SPAWN_FAILURE_EXIT_CODE`, `TIMING_PATH_RELATIVE`. |
| `scripts/gate/affected-tests.yaml` | Prefix→suite map; `scripts/checks/` → `tests/checks`, `scripts/gate/` → `tests/gate`, `tests/**` unplaced. |
| `package.json` | The aggregate `check` chain and the `test`/`pretest` wiring. |
| `doc/templates/test-plan-template.md` | Structure of this document. |

## 3. Coverage Overview

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Criterion (short) | TC IDs | Status |
|---|---|---|---|
| AC-F1-1 | Release-affecting path + no changeset ⇒ non-zero exit naming the missing changeset, count, bounded paths and remedy; one warm-up then three timed invocations, median and every sample < 1 000 ms | TC-CHGSET-006, -008, -020, -024, -028, -030, -031 | Covered |
| AC-F1-2 | Every changed path inside the documentation classes and no changeset ⇒ exit 0, documentation-only | TC-CHGSET-001, -002, -003, -004, -008, -012, -021 | Covered |
| AC-F1-3 | Only `packages/testkit/**` changed ⇒ exit 0, documentation-only | TC-CHGSET-005, -022 | Covered |
| AC-F1-4 | Exactly one changeset added and a release-affecting path changed ⇒ exit 0, satisfied | TC-CHGSET-023 | Covered |
| AC-F1-5 | A path matching no class is release-affecting, and a mutation that would exempt it is caught | TC-CHGSET-007, -009, -010, -011 | Covered |
| AC-F2-1 | Release suite fails the release-affecting/no-changeset delivery with the missing-changeset verdict, not a bare path list | TC-CHGSET-040, -046 | Covered |
| AC-F2-2 | Release-affecting delivery + exactly one valid changeset ⇒ exactly-one, no-modification, five-package-minor, non-empty-body and byte-identity all hold; `install-lifecycle-minor.md` byte-identical | TC-CHGSET-042, -043, -044, -045, -070, -071, -072 | Covered |
| AC-F2-3 | Documentation-only delivery + no changeset ⇒ every TC-RELEASE-001 arm and the shape arm pass | TC-CHGSET-041 | Covered |
| AC-F2-4 | Unresolvable base, non-repository, or malformed invocation ⇒ exit 2 naming the precondition and remedy, never satisfied | TC-CHGSET-025, -026, -027 | Covered |
| AC-F3-1 | Missing changeset ⇒ pre-check answers before the spawn, zero test-process spawns, run exits with the pre-check's code and message | TC-CHGSET-050, -051, -054 | Covered |
| AC-F3-2 | Missing changeset ⇒ the aggregate chain's pre-check step fails before the test step and the chain stops with the pre-check's code and message | TC-CHGSET-055, -056, -057, -058 | Covered |
| AC-F3-3 | Satisfied pre-check ⇒ exactly one test process spawned, battery verdict and exit code unchanged | TC-CHGSET-052, -053 | Covered |
| AC-F4-1 | `@coder`, `/run-plan`, `/check`, `/check-fix` and the lifecycle guide's delivery phase state the changeset-before-first-gate-run order; the generated plugin carries the same instruction | TC-CHGSET-060, -061, -062, -063, -064 | Covered |
| AC-F5-1 | Two runs over the same tree and base ⇒ byte-identical output, the same classification (independent of the order in which the changed paths are presented), no network, no file write, no build or test-runner spawn | TC-CHGSET-013, -029, -080 | Covered |

Every AC is mapped; there are no `TODO` rows and no orphan cases.

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

`API-#` and `EVT-#` are N/A (spec §8.1, §8.2: no HTTP surface, no event contract). The
data-model elements are contracts and are covered:

| ID | Element | TC IDs |
|---|---|---|
| DM-1 | Documentation-only class table `DOC-1`…`DOC-5` | TC-CHGSET-001…-006, -012 |
| DM-2 | Classification outcome (`documentation-only` / `release-affecting`, release-affecting subset, changesets-added count) | TC-CHGSET-006, -013, -023, -046 |
| DM-3 | Pre-check verdict (`satisfied` / `missing-changeset` / `cannot-classify`, exit code, bounded list, remedy) | TC-CHGSET-020…-027 |
| DM-4 | Base anchor (merge base of the configured base and `HEAD`) | TC-CHGSET-031, and TC-CHGSET-046's shared-anchor assertion |

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Threshold | TC IDs |
|---|---|---|
| NFR-1 | Every measured sample < 1 000 ms; one warm-up, three timed samples, all recorded, no widened tolerance | TC-CHGSET-028 |
| NFR-2 | Byte-identical output, 0 network, 0 writes, 0 build/test-runner spawns | TC-CHGSET-029 |
| NFR-3 | ≤ 10 paths then `+N more`, ≤ 2 KiB, no absolute path/clock/environment value | TC-CHGSET-024 (message), TC-CHGSET-025/026/027 (cannot-classify message) |
| NFR-4 | 0 release-affecting classifications of an unknown path or mutant | TC-CHGSET-007, -010, -011 |
| NFR-5 | 0 documentation-only deliveries that require a changeset | TC-CHGSET-001…-005, -012 |
| NFR-6 | 0 spawns on `missing-changeset`/`cannot-classify` on both wired surfaces | TC-CHGSET-050, -051, -054, -056 |
| NFR-7 | Battery verdict and exit code unchanged for a satisfied pre-check | TC-CHGSET-052, -053 |
| NFR-8 | 0 new dependencies, unchanged lockfile, pinned runtime and libraries only | TC-CHGSET-080 |
| NFR-9 | 100% of `.opencode/**` edits reflected in the regenerated plugin; prompt/doc conformance green | TC-CHGSET-061, -063 |
| NFR-10 | 0 edits to pre-existing changesets; `install-lifecycle-minor.md` unchanged in shape and (at the gate) byte-identical; exactly one changeset added with five packages at minor | TC-CHGSET-042, -045, -070, -072 (in-tree shape half: -071) |

## 4. Test Types and Layers

All cases are `bun:test` suites under `tests/**`, discovered by the single battery
(`pnpm test`) and run by the existing CI `ts-test` and `ts-aggregate` jobs. No new CI job,
no new aggregate script, no new dependency (spec `NG-4`, `NG-5`, `NFR-8`).

| Layer | Location | What it proves here |
|---|---|---|
| Unit / in-process | `tests/checks/changeset-classification.test.ts` over `scripts/checks/changeset/classification.ts` | The pure classification core: class table, default-requires, mutation resistance, order independence. |
| Contract (process boundary) | `tests/checks/changeset-precheck.test.ts` | The executable contract: three-way exit, message bounds, latency, determinism, hermeticity. |
| Contract + integration (pure verdict) | `tests/checks/changeset-release-verdict.test.ts` | The release suite's adopted verdict, the presence-vs-shape boundary, and this delivery's own release metadata. |
| Integration (delivered seams) | `tests/gate/changeset-precheck-wiring.test.ts` | `runBattery`'s pre-spawn seam and the aggregate chain's step order and stop semantics. |
| Documentation/prompt conformance | `tests/checks/changeset-lifecycle-guidance.test.ts` + two existing conformance tables | The four lifecycle surfaces and their generated counterparts. |
| Read-only live tree | `tests/checks/changeset-release-verdict.test.ts` (TC-CHGSET-071) | The delivered `install-lifecycle-minor.md` shape invariant; no delivery state assumed. |

### 4.1 Testability requirements the implementation must expose

These are declared here because the ACs cannot be observed deterministically without them.
They are seams, not an implementation task list; the delivery plan owns the filenames and
the code.

- **TR-1 — pure classification entry.** The shared core must export a function that takes
  an explicit changed-path list and an explicit added-changeset list and returns the
  classification, the release-affecting subset and the changesets-added count (`DM-2`). It
  must be importable with no git read, no process spawn and no filesystem write. Declared
  name for this plan: `classifyChangedPaths`, exported from
  **`scripts/checks/changeset/classification.ts`**; a single `CLASSIFICATION_MODULE` constant
  in each suite holds the specifier so a filename change touches one line per suite.
  **Why a subdirectory:** `scripts/checks/ci-topology.ts` (lines 341–355) scans the
  **top-level** `scripts/checks/*.ts` entries and fails any whose basename is not a substring
  of `package.json` or a workflow file. The classification core is a library — not invoked by
  the aggregate — so a top-level `scripts/checks/changeset-classification.ts` would fail the
  topology suites; a directory entry is skipped by `readdirSync` because it does not end in
  `.ts`. This follows the delivered `scripts/checks/id-prefix/register-loader.ts` precedent.
  The one top-level file this change adds, `scripts/checks/changeset-precheck.ts`, is the
  aggregate-invoked entry (TR-3) and therefore passes the same scan. If the implementation
  cannot expose this shape, the classification cases cannot be hermetic and the plan must be
  re-cut before delivery — this is a blocking coordination point, not a nicety.
- **TR-2 — pure release verdict.** The release suite's presence rule must be consumable as
  a pure function over the same two inputs, returning either "satisfied" or a failure whose
  message is the missing-changeset verdict (`F-5`, `DEC-2`). It must not read git itself.
  The live suite adapts its git reads into that function.
- **TR-3 — one declared pre-check entry.** The executable is invoked as one stable command
  string, held in a single `PRECHECK_COMMAND` constant per suite. Because
  `tests/gate/gate-wiring-invariants.test.ts` forbids `scripts/gate/` in the aggregate and
  `scripts/checks/` already maps to `tests/checks`, the entry belongs under
  `scripts/checks/` and stays **top-level** at `scripts/checks/changeset-precheck.ts` (by this
  plan's declaration; renaming it is a one-constant edit per suite plus the aggregate literal).
  It is the only top-level `scripts/checks/*.ts` file this change adds and it is invoked by the
  aggregate step, which is what `scripts/checks/ci-topology.ts` requires; the classification
  core it imports lives one level down (TR-1), where the same scan does not look.
  Declared invocation form: `bun run scripts/checks/changeset-precheck.ts --base REF`.
  **Default `REF`:** when `--base` is omitted the entry resolves the configured base **as CI
  and lanes resolve it, `origin/main-tools`** — the delivered release suite's anchor
  (`BASE` in `tests/checks/privacy-release.test.ts`) and the ref both CI jobs fetch
  (`git fetch --no-tags origin main-tools`, pinned by TC-CHGSET-058). A default of the
  local branch name alone (`main-tools`) would answer `cannot-classify` in CI, where only
  the remote-tracking ref exists; the default must therefore be the remote-tracking form.
  Fixtures that do not model a remote pass `--base main` (or their own baseline ref)
  explicitly. The declaration matches the implementation plan's placement reading N4.
- **TR-4 — case table as data.** The boundary case table must be a data structure
  (`{path, expected, class}` rows) exported for tests from
  `scripts/checks/changeset/classification.ts`, so the mutation probes can evaluate the same
  table against a mutant module copy. Mutation plumbing reuses
  `tests/checks/privacy-support.ts`'s `makeMutantCheck` / `mutateArrowFunction` pattern
  (a temp copy of the module imported through a `file://` URL), never an in-place edit to the
  delivered file.
- **TR-5 — runner seam without moving production wiring into the orchestrator.**
  `runBattery` gains an optional `preCheck` seam in `RunOptions` (the same shape as the
  existing `loadMap`, `ensureDirectory` and `childRunner` seams). The **real** pre-check must
  be wired in the `run` command path (`runRunCommand`), not as a default inside `runBattery`,
  so the delivered `TC-RUN-001…008` cases — which run `runBattery` against non-git scratch
  roots — keep passing unchanged. TC-CHGSET-054 proves the production wiring at process level.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC Coverage |
|---|---|---|---|---|---|
| TC-CHGSET-001 | DOC-1 `doc/**` paths are documentation-only | Happy Path | Unit | High | AC-F1-2 |
| TC-CHGSET-002 | DOC-2 top-level prose is documentation-only | Happy Path | Unit | High | AC-F1-2 |
| TC-CHGSET-003 | DOC-3 `.ai/memory/**` is documentation-only | Happy Path | Unit | High | AC-F1-2 |
| TC-CHGSET-004 | DOC-4 `.changeset/**` is documentation-only | Happy Path | Unit | High | AC-F1-2 |
| TC-CHGSET-005 | DOC-5 testkit-only is documentation-only | Happy Path | Unit | Critical | AC-F1-3 |
| TC-CHGSET-006 | Every named release-affecting area requires a changeset | Negative | Unit | Critical | AC-F1-1 |
| TC-CHGSET-007 | An unknown path is release-affecting | Negative | Unit | Critical | AC-F1-5 |
| TC-CHGSET-008 | A deletion contributes one changed path and classifies like any other | Edge Case | Unit | Important | AC-F1-1, AC-F1-2 |
| TC-CHGSET-009 | A rename across the boundary is release-affecting through both endpoints | Corner Case | Unit | Critical | AC-F1-5 |
| TC-CHGSET-010 | Mutant: default flipped to exempt is caught | Negative | Unit | Critical | AC-F1-5 |
| TC-CHGSET-011 | Mutant: testkit exemption widened to `packages/**` is caught | Negative | Unit | Critical | AC-F1-5 |
| TC-CHGSET-012 | Mutant: a removed documentation class is caught | Negative | Unit | Important | AC-F1-2 |
| TC-CHGSET-013 | Classification is independent of path order and duplicates | Edge Case | Unit | Important | AC-F5-1 |
| TC-CHGSET-020 | Missing changeset exits 1 with the ordered message | Happy Path | Contract | Critical | AC-F1-1 |
| TC-CHGSET-021 | Documentation-only delivery exits 0 | Happy Path | Contract | Critical | AC-F1-2 |
| TC-CHGSET-022 | Testkit-only delivery exits 0 through the CLI | Happy Path | Contract | High | AC-F1-3 |
| TC-CHGSET-023 | One changeset plus release-affecting edits exits 0 | Happy Path | Contract | Critical | AC-F1-4 |
| TC-CHGSET-024 | The message bounds the path list and its size | Edge Case | Contract | Important | AC-F1-1 |
| TC-CHGSET-025 | Unresolvable base exits 2, never satisfied | Negative | Contract | Critical | AC-F2-4 |
| TC-CHGSET-026 | A non-repository exits 2 | Negative | Contract | High | AC-F2-4 |
| TC-CHGSET-027 | A malformed invocation exits 2 | Negative | Contract | High | AC-F2-4 |
| TC-CHGSET-028 | Missing-changeset latency stays under one second | Performance | Contract | High | AC-F1-1 |
| TC-CHGSET-029 | Two runs are byte-identical, write nothing, and spawn no runner | Regression | Contract | Critical | AC-F5-1 |
| TC-CHGSET-030 | Untracked-but-not-ignored paths count; ignored paths do not | Edge Case | Contract | Critical | AC-F1-1 |
| TC-CHGSET-031 | A base that advanced after the branch cut does not hide the missing changeset | Corner Case | Contract | Important | AC-F1-1 |
| TC-CHGSET-040 | The release suite fails by verdict, not by path list | Regression | Contract | Critical | AC-F2-1 |
| TC-CHGSET-041 | The documentation-only delivery still passes every arm | Regression | Contract | Critical | AC-F2-3 |
| TC-CHGSET-042 | One valid changeset satisfies all five shape guarantees | Happy Path | Contract | Critical | AC-F2-2 |
| TC-CHGSET-043 | Two changesets: pre-check satisfied, suite fails exactly-one | Negative | Contract | Critical | AC-F2-2 |
| TC-CHGSET-044 | A wrong-shaped changeset: pre-check satisfied, suite fails by reason | Negative | Contract | Critical | AC-F2-2 |
| TC-CHGSET-045 | A modified or deleted pre-existing changeset fails the suite only | Negative | Contract | Important | AC-F2-2 |
| TC-CHGSET-046 | Both surfaces use the same vocabulary and the same verdict | Contract | Contract | Important | AC-F2-1 |
| TC-CHGSET-050 | Runner: missing changeset spawns no test process | Negative | Integration | Critical | AC-F3-1 |
| TC-CHGSET-051 | Runner: cannot-classify spawns no test process | Negative | Integration | Important | AC-F3-1 |
| TC-CHGSET-052 | Runner: satisfied pre-check spawns exactly one green child | Happy Path | Integration | Critical | AC-F3-3 |
| TC-CHGSET-053 | Runner: satisfied pre-check keeps a red child red | Regression | Integration | Critical | AC-F3-3 |
| TC-CHGSET-054 | Process level: the real `run` command spawns nothing on a missing changeset | Negative | Integration | Critical | AC-F3-1 |
| TC-CHGSET-055 | The aggregate runs the pre-check before the test step | Regression | Integration | Critical | AC-F3-2 |
| TC-CHGSET-056 | The aggregate stops at the failing pre-check step | Negative | Integration | Critical | AC-F3-2 |
| TC-CHGSET-057 | The six aggregate assertion groups in five suites are re-pinned with intent preserved | Regression | Integration | Critical | AC-F3-2 |
| TC-CHGSET-058 | No CI job changes and both pre-check jobs still fetch the base | Regression | Integration | Important | AC-F3-2 |
| TC-CHGSET-060 | The four `.opencode` surfaces carry the ordering rule | Happy Path | Documentation | Critical | AC-F4-1 |
| TC-CHGSET-061 | The generated Claude plugin carries the same instruction | Integration | Documentation | Critical | AC-F4-1 |
| TC-CHGSET-062 | The human guide's `### 6) delivery` section states the order | Happy Path | Documentation | Critical | AC-F4-1 |
| TC-CHGSET-063 | The conformance tables are re-pinned without weakening existing pins | Regression | Documentation | Important | AC-F4-1 |
| TC-CHGSET-064 | Removing the phrase from a temp copy is caught | Negative | Documentation | Important | AC-F4-1 |
| TC-CHGSET-070 | This delivery's changeset is exactly one, five packages, minor, with a body | Regression | Manual | Critical | AC-F2-2 |
| TC-CHGSET-071 | `install-lifecycle-minor.md` stays a valid five-package minor changeset | Regression | Contract | Important | AC-F2-2 |
| TC-CHGSET-072 | `gh-424-gate-battery-durations-minor.md` is pre-existing, not added | Regression | Manual | Important | AC-F2-2 |
| TC-CHGSET-080 | No new dependency, unchanged lockfile, no non-builtin import | Regression | Unit | Critical | AC-F5-1 |

### 5.2 Scenario Details

**Group A — classification core (pure, in-process)**

#### TC-CHGSET-001 - DOC-1 `doc/**` paths are documentation-only

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, DM-1, NFR-5
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release

**Preconditions**:

- `CLASSIFICATION_MODULE` (= `scripts/checks/changeset/classification.ts`) exports
  `classifyChangedPaths` (TR-1) and the case table (TR-4).

**Steps**:

1. Classify, one path at a time, fixtures from every DOC-1 sub-tree named in `DM-1`:
   `doc/spec/features/x.md`, `doc/changes/2026-12/f/chg-x-spec.md`, `doc/decisions/x.md`,
   `doc/guides/x.md`, `doc/templates/x.md`, `doc/overview/x.md`, `doc/planning/x.md`,
   `doc/00-index.md`.
2. Assert each row reports `documentation-only` with an empty release-affecting subset.

**Expected Outcome**:

- Every row: classification `documentation-only`, `releaseAffecting` is `[]`.

---

#### TC-CHGSET-002 - DOC-2 top-level prose is documentation-only

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, DM-1, NFR-5
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release

**Steps**:

1. Classify `README.md`, `AGENTS.md`, `CLAUDE.md`.

**Expected Outcome**:

- All three are `documentation-only`.
- `LICENSE` is **not** in the fixture set: it matches no class and is asserted as
  release-affecting in TC-CHGSET-007 (a declared consequence of the allowlist, see §8.2).

---

#### TC-CHGSET-003 - DOC-3 `.ai/memory/**` is documentation-only

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, DM-1, NFR-5
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release

**Steps**:

1. Classify `.ai/memory/agents/spec-writer/README.md`, `.ai/memory/lessons/x.md`,
   `.ai/memory/README.md`.

**Expected Outcome**:

- All are `documentation-only`.
- `.ai/rules/testing-strategy.md` and `.ai/agent/pm-instructions.md` are asserted
  release-affecting in TC-CHGSET-006 — the DOC-3 class must not swallow `.ai/**`.

---

#### TC-CHGSET-004 - DOC-4 `.changeset/**` is documentation-only

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, DM-1, NFR-5
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release

**Steps**:

1. Classify `.changeset/x-minor.md`, `.changeset/config.json`.

**Expected Outcome**:

- Both are `documentation-only`.
- Classification of a changeset path does not itself count as "a changeset was added":
  assert that classifying `.changeset/x-minor.md` with `addedChangesets: []` yields
  `documentation-only` with `changesetsAdded: 0`, so the docs-only arm cannot be satisfied
  by a `.changeset` path alone.

---

#### TC-CHGSET-005 - DOC-5 testkit-only is documentation-only

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, AC-F1-3, DM-1, NFR-5, A-7
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release

**Steps**:

1. Classify `packages/testkit/src/index.ts`, `packages/testkit/package.json`,
   `packages/testkit/src/conformance/x.ts`.

**Expected Outcome**:

- All are `documentation-only`; the release-affecting subset is `[]`.
- `packages/testkit-adjacent/…` (a path with a `testkit` prefix but not the directory) is
  classified in TC-CHGSET-009's neighbour probe as release-affecting, so the exemption is
  prefix-segment exact and not a substring match.

---

#### TC-CHGSET-006 - Every named release-affecting area requires a changeset

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, AC-F1-1, DM-1, NFR-4, A-3
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release

**Preconditions**:

- The table below is the fixture, one row per assertion.

**Steps**:

1. Classify each path with `addedChangesets: []` and assert `release-affecting`:

| Fixture path | Area |
|---|---|
| `packages/core/src/branding/index.ts` | publishable package |
| `packages/adapters/src/io/x.ts`, `packages/cli/src/index.ts`, `packages/mcp/src/x.ts`, `packages/opencode/src/x.ts` | the other four publishables |
| `scripts/gate/battery-durations.ts`, `scripts/checks/changesets-group.ts` | `scripts/**` |
| `tools/text-to-image` | `tools/**` |
| `tests/checks/privacy-release.test.ts` | `tests/**` |
| `.opencode/agent/coder.md`, `.opencode/command/check.md` | prompt surface |
| `.ados-claude/agents/coder.md`, `.ados-claude/skills/check/SKILL.md` | generated plugin |
| `.ai/agent/pm-instructions.md` | agent config |
| `.ai/rules/testing-strategy.md` | rules |
| `.github/workflows/ci.yml`, `.github/workflows/release.yml` | CI |
| `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `tsconfig.base.json`, `biome.json`, `bunfig.toml`, `.dependency-cruiser.cjs` | root workspace/build configuration |

2. Assert the release-affecting subset keeps the input order stable.

**Expected Outcome**:

- Every row is `release-affecting` and appears in `releaseAffecting`.
- `.changeset/config.json` is deliberately **absent** from this table: it is DOC-4 and is
  asserted documentation-only in TC-CHGSET-004, so a mutant that widens "config" into the
  release side fails there rather than being masked by a contradictory row here.

---

#### TC-CHGSET-007 - An unknown path is release-affecting

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, AC-F1-5, DM-1, NFR-4, RSK-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release

**Steps**:

1. Classify paths that match no declared class: `newarea/thing.txt`, `LICENSE`,
   `SECURITY.md`, `CONTRIBUTING.md`, `packages/testkit-notes.md`, `docx/a.md`
   (prefix-lookalike of `doc/`), `.ai/memoryx/a.md`, `.changesetx/a.md`, `toolsx`.

**Expected Outcome**:

- Every row is `release-affecting`; the count of release-affecting paths equals the row
  count.
- No row is exempted by a substring or fuzzy prefix match.

---

#### TC-CHGSET-008 - A deletion contributes one changed path and classifies like any other

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-1 (deletion contract), AC-F1-1, AC-F1-2, DM-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release

**Preconditions**:

- Spec revision 1.1 states the deletion contract in `F-1`: a deletion contributes **one**
  changed path at the deleted path and is classified like any other path.

**Steps**:

1. Classify a changed-path set that includes paths reported as deleted, in the form the
   implementation's changed-path reader produces (assert the reader's contract in
   TC-CHGSET-030/031; here use the plain path strings):
   `doc/guides/removed.md`, `packages/core/src/removed.ts`, `.opencode/command/removed.md`.
2. Assert each deletion yields exactly **one** entry in the changed-path set (a deletion is
   not expanded into a source-plus-tombstone pair, and the path is not dropped).
3. Assert mixing a deleted documentation path with a deleted release-affecting path yields
   `release-affecting` with the release-affecting subset naming only the package path.

**Expected Outcome**:

- A deleted documentation path alone ⇒ `documentation-only`.
- A deleted release-affecting path ⇒ `release-affecting`, and it is named in the subset.
- One deleted path in, one changed path out: a deleted `packages/**` file must not vanish
  from classification, and a deletion must not inflate the count the message prints.

---

#### TC-CHGSET-009 - A rename across the boundary is release-affecting through both endpoints

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1 (rename contract), AC-F1-5, DM-2, NFR-4
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release

**Preconditions**:

- Spec revision 1.1 states the rename contract in `F-1`: a rename contributes **both**
  endpoints, or appears as a deletion plus an addition when rename detection is disabled.
  Either representation must classify as release-affecting when the pair straddles the
  boundary.
- A hermetic fixture repo (TC-CHGSET-030's helper) in which `git mv doc/design.md
  packages/core/design.ts` and the inverse `git mv packages/core/old.ts doc/old.md` are
  both committed, plus a third pair `git mv doc/runbook.md scripts/runbook.ts`.

**Steps**:

1. Read the changed-path set through the delivered changed-path reader (not a hand-written
   list) and assert the reader yields **both** endpoints of each rename — or, with rename
   detection disabled, the equivalent deletion plus addition pair.
2. Classify `doc → packages`: assert `release-affecting` and that the destination
   `packages/core/design.ts` is named in the release-affecting subset.
3. Classify `packages → doc` (the inverse): assert `release-affecting` and that the source
   `packages/core/old.ts` is named — a rename out of a package is a change to the package,
   even when the destination is documentation.
4. Classify `doc → scripts`: assert `release-affecting` with `scripts/runbook.ts` named, so
   the boundary is proven on a second destination class and not only against `packages/`.
5. Assert no rename pair in the fixture is classified `documentation-only`.

**Expected Outcome**:

- Every cross-boundary rename is `release-affecting`; the case cannot pass as
  documentation-only through the documentation side of the pair, because both endpoints
  enter the set.
- A reader that drops one endpoint fails: the assertion names the missing endpoint, so the
  failure states which side of the rename the reader lost.

---

#### TC-CHGSET-010 - Mutant: default flipped to exempt is caught

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, AC-F1-5, NFR-4, RSK-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release, @mutant

**Preconditions**:

- `makeMutantCheck`-style temp copy of `CLASSIFICATION_MODULE`
  (`scripts/checks/changeset/classification.ts`) (TR-4).

**Steps**:

1. Build a mutant whose default branch returns `documentation-only` for an unmatched path
   (the inverted allowlist).
2. Evaluate the exported case table against the mutant.
3. Assert the mutant fails on TC-CHGSET-007's unknown rows and TC-CHGSET-006's area rows,
   and that the failure set names at least one of the fixtures.
4. Assert the unmutated module passes the same table (non-vacuity).

**Expected Outcome**:

- The mutant is detected; the failure count is greater than zero and names fixtures.
- The live module reports zero failures on the same table.

---

#### TC-CHGSET-011 - Mutant: testkit exemption widened to `packages/**` is caught

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, AC-F1-5, NFR-4, RSK-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release, @mutant

**Steps**:

1. Replace the DOC-5 predicate's `packages/testkit` with `packages` in the temp copy.
2. Evaluate the table; assert failures on the five publishable paths of TC-CHGSET-006.
3. Build a second mutant that widens DOC-1 to any path containing `doc` (so `docx/a.md`
   and `newarea/doc.txt` become exempt) and assert TC-CHGSET-007 fails on those rows.
4. Assert the live module still passes both tables.

**Expected Outcome**:

- Both breadth mutants are caught by name; the live module passes.
- No mutant is allowed to make a `packages/*` (non-testkit) path documentation-only.

---

#### TC-CHGSET-012 - Mutant: a removed documentation class is caught

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-1, AC-F1-2, NFR-5, RSK-3
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release, @mutant

**Steps**:

1. Remove the DOC-2 predicate from the temp copy.
2. Evaluate the table; assert TC-CHGSET-002's three rows now fail as release-affecting.
3. Repeat for DOC-3 and DOC-4 (one mutant each, same table, asserted row-by-row).

**Expected Outcome**:

- Removing any declared class breaks exactly that class's positive fixtures and no other
  class's, so a future class added without a fixture fails loudly (RSK-3).

---

#### TC-CHGSET-013 - Classification is independent of path order and duplicates

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-1, AC-F5-1 (path-order clause), DM-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts`
**Tags**: @backend, @release

**Preconditions**:

- Spec revision 1.1 extends `AC-F5-1`: two runs over the same tree and base must yield the
  **same classification**, and that classification is **independent of the order in which
  the changed paths are presented**.

**Steps**:

1. Classify a mixed set; classify its reverse, a sorted copy, and a copy with duplicates.
2. Assert the classification string, the sorted release-affecting subset and
   `changesetsAdded` are equal across all four inputs.

**Expected Outcome**:

- The four results are deep-equal (after subset sorting).
- The release-affecting subset is deduplicated: duplicates do not inflate the count that
  the message prints.

**Notes**: This case is the direct proof of `AC-F5-1`'s path-order clause (added in spec
revision 1.1); it is no longer an attributed proof of `F-1`'s prose alone.

**Group B — pre-check executable contract (process boundary)**

#### TC-CHGSET-020 - Missing changeset exits 1 with the ordered message

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, F-2, AC-F1-1, DM-3, NFR-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-precheck.test.ts`
**Tags**: @backend, @release, @cli

**Preconditions**:

- Hermetic fixture (see §6): a committed baseline on `main`, a branch that adds
  `packages/core/src/added.ts` and `scripts/checks/touched.ts`, no `.changeset/*.md` added.

**Steps**:

1. Run the pre-check with `--base main` from the fixture root.
2. Assert the exit code is `1`.
3. Assert the message contains, in increasing index order: `missing changeset`,
   `2` (the count), `packages/core/src/added.ts`, `scripts/checks/touched.ts`, and the
   remedy tokens `.changeset/`, `minor`, and `documentation-only`.
4. Assert the message does **not** render `satisfied` and does not print an absolute path.

**Expected Outcome**:

- Exit `1`; ordered message per `F-2`; the remedy names adding one changeset with the five
  fixed-group packages at `minor` and states that documentation-only deliveries need none.
- Phrase contract landed by the implementation: the literal `missing changeset` (P2) and
  the remedy words `.changeset/` and `documentation-only`.

---

#### TC-CHGSET-021 - Documentation-only delivery exits 0

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, F-2, AC-F1-2, DM-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-precheck.test.ts`
**Tags**: @backend, @release, @cli

**Preconditions**:

- Fixture whose change touches one path from each of DOC-1…DOC-4 and no `.changeset` file.

**Steps**:

1. Run the pre-check with `--base main`.
2. Assert exit `0`, the output contains `documentation-only`, and it names the
   changed-path count (`T-10` observability, spec §10).
3. Assert the output does not contain `missing changeset`.

**Expected Outcome**:

- Exit `0`; the satisfied line names the classification and the changed-path count.

---

#### TC-CHGSET-022 - Testkit-only delivery exits 0 through the CLI

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-3, DM-3, A-7
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-precheck.test.ts`
**Tags**: @backend, @release, @cli

**Steps**:

1. Fixture whose only change is `packages/testkit/src/index.ts`; run the pre-check.
2. Assert exit `0` and `documentation-only`.

**Expected Outcome**:

- Flow 3 of the spec holds end-to-end through the executable, not only in the pure core.

---

#### TC-CHGSET-023 - One changeset plus release-affecting edits exits 0

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, AC-F1-4, DM-2, DM-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-precheck.test.ts`
**Tags**: @backend, @release, @cli

**Preconditions**:

- Fixture whose change adds `packages/core/src/added.ts` **and** a syntactically valid
  `.changeset/gh-000-shape-minor.md` (five packages, `minor`, non-empty body).

**Steps**:

1. Run the pre-check with `--base main`.
2. Assert exit `0` and `satisfied`.
3. Repeat with a deliberately malformed changeset body (content irrelevant) and assert the
   pre-check still exits `0` — the shape rule is the suite's (§8.2 A-5, division of
   responsibility).

**Expected Outcome**:

- Exit `0` on presence alone; a wrong-shaped changeset does not make the pre-check fail.

---

#### TC-CHGSET-024 - The message bounds the path list and its size

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-2, AC-F1-1, NFR-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-precheck.test.ts`
**Tags**: @backend, @release, @cli

**Steps**:

1. Fixture with 25 release-affecting paths (mixed `packages/`, `scripts/`, `tests/`).
2. Assert exit `1`, that exactly 10 paths are printed, that the tail reads `+15 more`,
   that the printed count is `25`, and that the whole output (stdout+stderr) is ≤ 2 048
   bytes.
3. Assert no line starts with `/`, contains the fixture root, contains `~`, `://`, an ISO
   timestamp, or a value from the process environment (inject a sentinel
   `GH423_SENTINEL=sentinel-value` into the child environment and assert it is absent from the
   output).
4. Repeat with exactly 10 and exactly 11 paths to pin the boundary (`+0 more` must not
   appear; 11 must print 10 plus `+1 more`).

**Expected Outcome**:

- ≤ 10 paths, `+N more` tail with the correct remainder, ≤ 2 KiB, and none of the four
  forbidden content classes appears.

---

#### TC-CHGSET-025 - Unresolvable base exits 2, never satisfied

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, AC-F2-4, DM-3, RSK-8, DEC-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-precheck.test.ts`
**Tags**: @backend, @release, @cli

**Preconditions**:

- A fixture repo with no ref named `does-not-exist`; and a second arm that deletes
  `refs/remotes/origin/main-tools` after cloning, so the **production default anchor** no
  longer resolves.

**Steps**:

1. Run with `--base does-not-exist`; assert exit `2`.
2. Run with **no `--base`** after removing the default anchor; assert exit `2` — this is the
   arm that proves the default is the configured base rather than a hard-coded local branch.
3. Assert the message names the unresolvable ref and one remedy (a fetch or a resolvable
   base), and contains neither `satisfied` nor `documentation-only`.
4. Assert exit `2 !== 0` explicitly, so "cannot evaluate" is never read as a pass.
5. Run with a path-like `--base` (an absolute value); assert exit `2`, the value is not
   echoed, and the remedy still names the fetch — the remedy is chosen per cause (`NFR-3`).

**Expected Outcome**:

- Exit `2` with a named precondition and remedy on every arm; the verdict string is never
  `satisfied` and no absolute path is printed.

---

#### TC-CHGSET-026 - A non-repository exits 2

**Scenario Type**: Negative
**Impact Level**: High
**Priority**: High
**Related IDs**: F-2, AC-F2-4, DM-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-precheck.test.ts`
**Tags**: @backend, @release, @cli

**Steps**:

1. Create a temp directory with no `.git`; run the pre-check with `--base main`.
2. Assert exit `2`, the message names "not a repository" (or the equivalent declared
   precondition phrase) and the working-directory remedy (run from the repository root),
   and no path classification is printed. The remedy is cause-specific: it does not name a
   base fetch here.

**Expected Outcome**:

- Exit `2`; the run does not silently treat the empty tree as documentation-only.

---

#### TC-CHGSET-027 - A malformed invocation exits 2

**Scenario Type**: Negative
**Impact Level**: High
**Priority**: High
**Related IDs**: F-2, AC-F2-4, DM-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-precheck.test.ts`
**Tags**: @backend, @release, @cli

**Steps**:

1. Run each of: `--base` with no value; `--base -x`; an unknown flag `--skip`; two
   `--base` values; a positional argument. A bare invocation is **not** malformed:
   it resolves the production default anchor (TR-3), and its `cannot-classify`
   arm is TC-CHGSET-025 arm 2.
2. Assert exit `2` for each and a message naming the malformed invocation; a
   path-like token is not echoed back.
3. Assert no bypass flag exists: `--skip`, `--force`, `--no-verify` are all rejected
   (spec §21: the change adds no override that skips the pre-check).

**Expected Outcome**:

- Every malformed form exits `2`; an override cannot be discovered by probing flags.

---

#### TC-CHGSET-028 - Missing-changeset latency stays under one second

**Scenario Type**: Performance
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F1-1, NFR-1, RSK-1, A-4
**Test Type(s)**: Performance
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-precheck.test.ts`
**Tags**: @backend, @release, @perf

**Preconditions**:

- The TC-CHGSET-020 fixture, reused verbatim (same tree, same base, same verdict).
- **Reference host** — defined here and used by `TA-1` and `OQ-4`: the developer or lane host
  that runs the gate battery, i.e. the host this case is executed on. It is not "any host",
  and it is not a GitHub-hosted runner.
- **What is measured**: the pre-check is spawned as a **child process** (the same way the
  gate invokes it), and the case measures that child's wall clock — process start, Bun module
  load, the git reads, the message, and process exit. Nothing in the parent process is
  measured.
- **What is warmed**: one complete invocation of the delivered pre-check against this fixture,
  its result discarded. Nothing else is warmed; the case does not warm a build.
- **No build runs during measurement**: the pre-check is a script, not a compiled artifact;
  the case does not invoke `pnpm build`, `pretest`, or any `tsc`/`biome` step.

**Steps**:

1. Warm-up: run the pre-check once as a child process; assert exit `1` (the warm-up must
   produce the same verdict, otherwise the measurement is of the wrong case) and discard the
   duration.
2. For `i` in `1..3`: `start = performance.now()`, spawn the same invocation as a child,
   `end = performance.now()`, push `end - start`. Assert each run exits `1` before timing
   is trusted.
3. Compute the median of the three samples (upper-middle value of the sorted three, the
   same helper style as `tests/checks/privacy-performance.test.ts`).
4. Assert `samples.every((s) => s < 1_000)` **and** `median < 1_000`, with both assertions
   carrying a message that records `samples[0]`, `samples[1]`, `samples[2]` and the median,
   so a failure states the three observed values.
5. Do not retry, do not take the minimum, do not widen the bound, and do not re-measure on
   failure. The case is a plain `test`, not `test.concurrent`.

**Expected Outcome**:

- Three recorded samples with the median and every sample strictly under 1 000 ms on the
  reference host.
- On failure the three raw values appear in the assertion message (RSK-1's evidence
  requirement) and the remedy is a re-measure on the reference host, never a tolerance
  change.
- **CI route**: a CI run that fails the bound is treated as inconclusive, not as a widened
  contract. The failing run's three recorded values are re-measured on the reference host; if
  the reference-host samples pass, the CI failure is escalated as a host finding against that
  runner, and the bound stays at 1 000 ms. A CI failure never redefines the reference host.

**Notes / Clarifications**:

- **Anti-flake without weakening**: `bunfig.toml` sets no concurrency option, so Bun executes
  test files **sequentially** in one process rather than concurrently in a process pool; the
  residual risk is CPU contention from other processes on the same host, not same-pool
  parallelism. Mitigations: one known-good warm-up, three sequential timed samples, no
  parallel spawns inside the case, and a bound with roughly an order of magnitude of headroom
  over a warm script invocation. The bound is a product contract from `NFR-1`; the case is
  deliberately the only wall-clock assertion in this plan. If it ever proves unreachable, the
  correct action is to escalate the host, not to edit the number. The case records evidence
  rather than absorbing it.

---

#### TC-CHGSET-029 - Two runs are byte-identical, write nothing, and spawn no runner

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, AC-F5-1, NFR-2, NFR-8
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-precheck.test.ts`
**Tags**: @backend, @release, @determinism

**Preconditions**:

- The TC-CHGSET-020 fixture.
- A temp `PATH` directory holding recording stubs for `bun`, `pnpm`, `node`, `sh`, `bash`
  and `git`. Each stub appends its argv to a recorder file and exits 0.
- The real Bun binary is `process.execPath`, spawned by absolute path, so the stubs affect
  only children of the pre-check.

**Steps**:

1. Snapshot the fixture with `snapshotTree`-style content+mode hashing and record
   `git status --porcelain`.
2. Run the pre-check twice with the stubbed `PATH` and the same `--base`.
3. Assert `stdout` and `stderr` are byte-identical between the two runs and the exit codes
   match.
4. Assert the fixture snapshot and `git status` are unchanged after both runs (0 writes).
5. Read the recorder and assert every recorded invocation is a bounded local git read
   (`merge-base`, `diff`, `ls-files`, `rev-parse`); assert none is `bun`/`pnpm`/`node`/
   `sh`/`bash` (0 build and 0 test-runner spawns).
6. Assert the pre-check's own module graph imports no `node:http`, `node:https`,
   `node:net`, `node:tls`, `node:dns`, contains no `fetch(`, and no non-builtin import
   other than what the workspace already pins (0 network surface; shared with
   TC-CHGSET-080).

**Expected Outcome**:

- Two byte-identical runs; zero writes; zero build/test-runner spawns; zero network
  capability in the import graph.

---

#### TC-CHGSET-030 - Untracked-but-not-ignored paths count; ignored paths do not

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, AC-F1-1, DM-4
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-precheck.test.ts`
**Tags**: @backend, @release

**Preconditions**:

- Fixture with `.gitignore` carrying `tmp/`, `node_modules/`, `.ai/local/`.

**Steps**:

1. Arm A: leave a committed-clean tree and create an untracked
   `tests/helpers/uncommitted.ts` (not ignored). Run the pre-check; assert exit `1` and
   that the untracked path is named as release-affecting.
2. Arm B: create only ignored files (`tmp/scratch.txt`, `node_modules/x`, `.ai/local/y`).
   Run the pre-check; assert exit `0` and `documentation-only` — ignored paths are never
   in the changed-path set.
3. Arm C: modify a tracked file without committing it (working-tree diff) and assert it is
   classified, proving the union of committed + working-tree + untracked.
4. Arm D: a non-ASCII path (`doc/café-guide.md`) on an otherwise documentation-only branch;
   assert exit `0` and `documentation-only`, proving the reads disable `core.quotePath`
   instead of classifying a C-quoted name. A non-ASCII-named added changeset
   (`.changeset/café-minor.md`) alongside a release-affecting edit asserts exit `0` and the
   `1 changeset` verdict.
5. Arm E: an **untracked** `.changeset/untracked-minor.md` alongside a release-affecting
   edit; assert exit `0` and the `1 changeset` verdict — the pre-check answers from the
   working tree, and CI answers from the committed state.

**Expected Outcome**:

- Committed, working-tree and untracked-but-not-ignored paths are all classified; ignored
  paths are absent from the set and from the count; a non-ASCII path classifies by its class.
  An untracked changeset satisfies the local pre-check (the declared working-tree residual).

---

#### TC-CHGSET-031 - A base that advanced after the branch cut does not hide the missing changeset

**Scenario Type**: Corner Case
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-1, AC-F1-1, DM-4, RSK-7
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-precheck.test.ts`
**Tags**: @backend, @release

**Preconditions**:

- Fixture: branch off `main` at commit `A`; branch adds `packages/core/x.ts`; then advance
  `main` with unrelated commits `B` and `C` (one of which adds an unrelated changeset on
  the base).

**Steps**:

1. Run the pre-check with `--base main` (now at `C`).
2. Assert exit `1` and the release-affecting subset names only the branch's own path, not
   the base's changes afterward.
3. Assert the changesets-added count is `0` — a changeset added on the base after the
   branch was cut is not counted as this delivery's.

**Expected Outcome**:

- The verdict is anchored on the merge base (`DM-4`): the base's later changes are neither
  classified as the delivery's nor counted as its changesets.

**Group C — release-suite adoption and the presence/shape boundary**

#### TC-CHGSET-040 - The release suite fails by verdict, not by path list

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, F-5, AC-F2-1, NFR-3, A-8
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-release-verdict.test.ts`
**Tags**: @backend, @release

**Preconditions**:

- The pure release verdict (TR-2) imported from the delivered suite's module.

**Steps**:

1. Evaluate the verdict for `(changedPaths: [packages/core/x.ts, scripts/y.ts],
   addedChangesets: [])`.
2. Assert the verdict is a failure whose message contains `missing changeset`, the count
   `2`, both bounded paths, and the remedy tokens (`.changeset/`, `minor`,
   `documentation-only`).
3. Assert the message is not the bare path assertion: it must contain a cause sentence —
   operationalised as "the message contains the word `changeset`, a remedy phrase (`Add one
   changeset`, or the `.changeset/` + `minor` tokens), and a path count", and that it differs from
   `JSON.stringify(releaseAffecting)` and from the paths joined by newlines.
4. Assert the message is ≤ 2 KiB and carries no absolute path.

**Expected Outcome**:

- The suite reports the same missing-changeset verdict as the pre-check, with the cause and
  the remedy; the delivered `expect(publishable).toEqual([])` payload is gone (A-8).

---

#### TC-CHGSET-041 - The documentation-only delivery still passes every arm

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, F-5, AC-F2-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-release-verdict.test.ts`
**Tags**: @backend, @release

**Steps**:

1. Evaluate the verdict for a docs-only path set with `addedChangesets: []`; assert it
   returns satisfied and does not throw.
2. Assert the shape arm returns early for the same input (call it and assert it reports
   "no changeset required" rather than throwing `expected exactly one added changeset`).

**Expected Outcome**:

- Both arms pass with no changeset, as Flow 2 requires; the previous `early return` in the
  shape arm is preserved in behaviour (docs-only still passes).

---

#### TC-CHGSET-042 - One valid changeset satisfies all five shape guarantees

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-5, AC-F2-2, NFR-10
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-release-verdict.test.ts`
**Tags**: @backend, @release

**Preconditions**:

- In-memory fixtures using the suite's exported `parseChangeset` and `validateChangeset`.
- A valid changeset text: the five fixed-group packages at `minor`, non-empty body.

**Steps**:

1. Assert `validateChangeset(valid)` is `[]`.
2. Assert the presence verdict reports exactly-one added.
3. Assert a modified pre-existing changeset is reported by `preExistingViolations` as
   `modified`, and a deleted one as `deleted` (byte-identity guarantee).
4. Assert the five guarantees are all still asserted by the suite source: read
   `tests/checks/privacy-release.test.ts` and assert it still contains
   `toHaveLength(1)`, the `[MD]\t` no-modification assertion, `validateChangeset(`,
   `body.length`, and `preExistingViolations(` — i.e. the adoption did not drop a rule.

**Expected Outcome**:

- All five guarantees hold and remain asserted by the delivered suite.

---

#### TC-CHGSET-043 - Two changesets: pre-check satisfied, suite fails exactly-one

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, F-5, AC-F2-2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-release-verdict.test.ts` (+ the pre-check fixture helper)
**Tags**: @backend, @release

**Steps**:

1. Build a fixture repo that adds two `.changeset/*.md` files and one
   `packages/core/x.ts`.
2. Run the pre-check; assert exit `0`, `satisfied` (presence only).
3. Evaluate the release verdict with both changesets in `addedChangesets`; assert it fails
   and names exactly-one ("found: a, b").

**Expected Outcome**:

- The pre-check and the suite do not duplicate or contradict: presence is satisfied, shape
  is failed by the suite.

---

#### TC-CHGSET-044 - A wrong-shaped changeset: pre-check satisfied, suite fails by reason

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, F-5, AC-F2-2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-release-verdict.test.ts`
**Tags**: @backend, @release

**Steps**:

1. For each of four mutant changeset texts — (a) missing `@delivery-os/mcp`,
   (b) `@delivery-os/core: patch`, (c) `@delivery-os/testkit` listed,
   (d) empty body — evaluate `validateChangeset`.
2. Assert each returns a failure naming the right cause (five packages / `core` minor /
   testkit / body).
3. For each, run the pre-check against a fixture carrying that changeset and assert exit
   `0`.

**Expected Outcome**:

- The suite fails each wrong shape by name; the pre-check stays satisfied. This is the
  proof that the pre-check does not validate shape (spec `F-2`, `§7.2 [OUT]`).

---

#### TC-CHGSET-045 - A modified or deleted pre-existing changeset fails the suite only

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-5, AC-F2-2, NFR-10, NG-2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-release-verdict.test.ts`
**Tags**: @backend, @release

**Steps**:

1. Fixture: base has `.changeset/old-minor.md`; the branch edits it (arm A) or deletes it
   (arm B) and adds no new changeset.
2. Run the pre-check on both arms; assert exit `0` — every changed path is DOC-4, so the
   presence rule is satisfied by classification.
3. Evaluate the release verdict; assert arm A fails `pre-existing changeset modified` and
   arm B fails `pre-existing changeset deleted`.
4. Drive the **live adapter** (`liveReleaseVerdict`) over both fixture repos with no added
   changeset and assert the same two failures, plus a control arm (an untouched pre-existing
   changeset on a documentation-only branch) that is `satisfied`. The claim that the suite
   catches the edit is thereby proved on the production path, not only on the pure function
   (review iteration 1, F-1).

**Expected Outcome**:

- The pre-check does not become the byte-identity gate; the suite keeps it. Declared
  boundary consequence: a delivery that only edits existing changesets is classified
  documentation-only and still fails the suite, which is exactly why both surfaces exist.

---

#### TC-CHGSET-046 - Both surfaces use the same vocabulary and the same verdict

**Scenario Type**: Contract
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-1, F-5, AC-F2-1, DM-2, DM-3, DEC-2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-release-verdict.test.ts` (+ pre-check fixture helper)
**Tags**: @backend, @release

**Steps**:

1. For one fixture input, obtain the pre-check's message (process) and the release
   verdict's message (pure).
2. Assert both contain the same classification words (`release-affecting` for a
   release-affecting delivery, `documentation-only` for a docs-only one) and the same
   bounded-paths vocabulary.
3. Assert both anchor on the same merge base: read the two source modules and assert each
   resolves the base through the shared base-anchor export (a single `BASE_ANCHOR`-style
   symbol imported by both), rather than two independent `merge-base` calls with separately
   hard-coded refs.

**Expected Outcome**:

- One boundary, two surfaces, same words (`F-5`, `DEC-2`); no second hard-coded base ref.

**Group D — wiring ahead of the battery**

#### TC-CHGSET-050 - Runner: missing changeset spawns no test process

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-3, AC-F3-1, NFR-6, A-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/changeset-precheck-wiring.test.ts`
**Tags**: @backend, @gate

**Preconditions**:

- `runBattery` from the delivered `scripts/gate/battery-durations.ts`, with the `preCheck`
  seam (TR-5) supplied by the case.
- A recording `childRunner` that pushes its arguments (the delivered seam pattern).

**Steps**:

1. Run `runBattery({ root, preCheck: () => ({ verdict: "missing-changeset", exitCode: 1,
   message: "…" }), childRunner: recording(calls, …) })`.
2. Assert `calls.length === 0`.
3. Assert the outcome exit code is `1` and its diagnostic/message carries the pre-check's
   message verbatim.
4. Assert no table is printed (`outcome.table` is undefined) and no timing file is written
   in the root (the pre-check answers before the setup path).

**Expected Outcome**:

- Zero spawns, the pre-check's exit code and message, no table, no scratch file.

---

#### TC-CHGSET-051 - Runner: cannot-classify spawns no test process

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-3, AC-F3-1, NFR-6, RSK-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/changeset-precheck-wiring.test.ts`
**Tags**: @backend, @gate

**Steps**:

1. Same as TC-CHGSET-050 with `verdict: "cannot-classify", exitCode: 2`.
2. Assert `calls.length === 0`, exit code `2`, and the message names the remedy.
3. Assert the exit code is not coerced to `0` anywhere in the runner path.

**Expected Outcome**:

- "Cannot evaluate" never becomes a pass through the runner, and never starts a battery.

---

#### TC-CHGSET-052 - Runner: satisfied pre-check spawns exactly one green child

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-3, AC-F3-3, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/changeset-precheck-wiring.test.ts`
**Tags**: @backend, @gate

**Steps**:

1. Run with a satisfied `preCheck` and `childGreen(...)`, using `loadMap: loadMapOf(...)` as
   the delivered cases do.
2. Assert `calls.length === 1`, `calls[0]` equals
   `["test", "--timings=REL_PATH", "--update-timings"]`, the exit code is `0`, and the table
   is printed.

**Expected Outcome**:

- Exactly one spawn, unchanged arguments and verdict: the pre-check adds no second
  execution and changes no pass/fail.

---

#### TC-CHGSET-053 - Runner: satisfied pre-check keeps a red child red

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-3, AC-F3-3, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/changeset-precheck-wiring.test.ts`
**Tags**: @backend, @gate

**Steps**:

1. Run with a satisfied `preCheck` and `childRed(...)`; assert one spawn and exit `1`.
2. Run with a satisfied `preCheck` and a child returning `2`; assert exit `2`.
3. Assert the table still prints on red (the delivered behaviour).

**Expected Outcome**:

- The battery's own outcome and exit code are unchanged for a satisfied pre-check.

---

#### TC-CHGSET-054 - Process level: the real `run` command spawns nothing on a missing changeset

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-3, AC-F3-1, NFR-6, RSK-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/changeset-precheck-wiring.test.ts`
**Tags**: @backend, @gate

**Preconditions**:

- A fixture repo (TC-CHGSET-020 shape) that **also** contains
  `sentinel.test.ts` whose body writes `sentinel-ran.txt` next to itself — a file the child
  would create if it ever ran (never named `*.test.ts` for fixtures is respected: this is a
  fixture *inside* the temp repo, deliberately a test file in the fixture's own tree, not in
  this repository).
- The fixture's baseline commit is tagged by **both** a local `main` ref and a
  `refs/remotes/origin/main-tools` ref, because step 1 spawns the entry with **no `--base`**
  and the production default anchor is `origin/main-tools` (TR-3, placement reading N2). A
  fixture carrying only a `main` baseline would exercise the wrong default and would make
  the case pass for the wrong reason.

**Steps**:

1. Spawn the real entry, with `cwd = fixture` and **no `--base` argument**:
   `bun run ABS_ROOT/scripts/gate/battery-durations.ts run` (Bun started by
   `process.execPath`; the fixture's `PATH` unchanged). The entry resolves the production
   default anchor, `origin/main-tools`, which the fixture provides at its baseline commit.
2. Assert exit `1` and stderr carrying the missing-changeset message.
3. Assert `sentinel-ran.txt` does not exist ⇒ the test process never spawned.
4. Assert `FIXTURE_ROOT/tmp/tmpdir/gate-battery-timings.json` does not exist ⇒ the pre-check
   answered before the runner's setup path, which is the deterministic proof that nothing
   downstream of the pre-check executed.
5. Satisfied arm: add a valid changeset, re-run, and assert the sentinel file appears
   **once** (a second run would append twice; assert one line) and the exit code equals the
   sentinel's declared code.
6. **Non-vacuity guard for step 4**: in the same satisfied arm, assert
   `FIXTURE_ROOT/tmp/tmpdir/gate-battery-timings.json` **is** written — it exists, parses as
   JSON, carries `version` and a `files` object, and has a non-zero size. If the satisfied arm
   does not write it, the case fails with that message: an absent file on the missing-changeset
   arm only proves something if the file is written when the run proceeds.

**Expected Outcome**:

- On a missing changeset: zero spawns observed by two independent signals (sentinel absent,
  scratch file absent) and the pre-check's code and message, with the anchor resolved from
  the production default rather than a fixture-specific `--base`.
- On a satisfied pre-check: exactly one spawn (one sentinel line), the child's verdict, and
  the timing scratch file written with the expected shape — which is what makes the earlier
  absence assertion non-vacuous.
- This case also proves the production wiring lives on the `run` command path (TR-5), not
  only in the injected seam, and that the default anchor resolves in a CI-shaped fixture
  (N2).

**Notes**: A `PATH` stub for `bun` would not distinguish the runner from the child — both
are the same binary — so the observation is a child side effect plus the pre-spawn scratch
file rather than a stubbed executable. Step 6 exists because a "must not exist" assertion is
only meaningful next to a positive control: the satisfied arm must produce the file, or the
missing-changeset arm's absence proves nothing.

---

#### TC-CHGSET-055 - The aggregate runs the pre-check before the test step

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-3, AC-F3-2, NFR-6, DEC-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/changeset-precheck-wiring.test.ts`
**Tags**: @backend, @gate

**Steps**:

1. Parse `package.json` `scripts.check` into steps on ` && `.
2. Assert exactly one step equals `PRECHECK_COMMAND`.
3. Assert `indexOf(PRECHECK_COMMAND) < indexOf("pnpm test")`.
4. Assert the five named checks still appear in the order lint → format:check →
   typecheck → test → check:boundaries (the property `script-surface.ts` and
   `id-prefix-register-binding.test.ts` already assert — re-asserted here so a reordering
   edit fails in this suite too).
5. Assert the aggregate contains no bypass token and no `scripts/gate/` substring.

**Expected Outcome**:

- The pre-check step exists once, sits immediately before the test step, and the aggregate's
  invariant properties survive.

---

#### TC-CHGSET-056 - The aggregate stops at the failing pre-check step

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-3, AC-F3-2, NFR-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/changeset-precheck-wiring.test.ts`
**Tags**: @backend, @gate

**Preconditions**:

- The missing-changeset fixture (TC-CHGSET-020 shape).
- A temp `PATH` directory holding a **recording `pnpm` stub** that appends its argv to a
  recorder file and exits `0`. It stands in for the three prefix steps
  (`pnpm lint && pnpm format:check && pnpm typecheck`), which cannot succeed in a bare
  fixture. Only `pnpm` is stubbed: the pre-check step is a `bun run …` invocation, so the
  real entry runs and produces its real verdict, exit code and message (placement reading
  N3).

**Steps**:

1. Take the real step list and the index of the test step.
2. Build the executed prefix as the steps from the chain start through the pre-check step,
   joined by ` && `, followed by `&& SENTINEL` where SENTINEL is a marker-writing command.
3. Execute that prefix via `sh -c` with `cwd` = the missing-changeset fixture and `PATH`
   = the stub directory followed by the real `PATH`.
4. Assert the process exits `1` and the pre-check's message appears in the combined output.
5. Assert the recorder shows exactly the three prefix invocations (`lint`, `format:check`,
   `typecheck`) and **no invocation after the pre-check step**, and that the sentinel marker
   file was not created — together these prove the `&&` chain stopped at the pre-check.
6. Assert the failing step's exit code equals the pre-check's declared code (not `1` by
   coincidence — compare with the code observed in TC-CHGSET-020).

**Expected Outcome**:

- The `&&` chain stops at the pre-check step with the pre-check's own exit code and message;
  a later step (standing in for the test step) is not reached and the sentinel is absent.
- The prefix steps are satisfied by the stub, so the case observes the pre-check's behaviour
  rather than a `lint`/`typecheck` failure that would mask it.

**Notes**: The real `pnpm test` step is deliberately replaced by a sentinel: executing it
would run the full battery. Position is covered by TC-CHGSET-055, stop semantics here, and
the runner's own no-spawn behaviour by TC-CHGSET-050/054.

---

#### TC-CHGSET-057 - The six aggregate assertion groups in five suites are re-pinned with intent preserved

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-3, AC-F3-2, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/changeset-precheck-wiring.test.ts` + in-place edits to five suites
**Tags**: @backend, @gate

**Preconditions**:

- **Six assertion groups in five suites** pin the aggregate chain today (twelve individual
  assertions), and every one of them must move in the same change or stay untouched as
  stated:
  1. `tests/gate/gate-wiring-invariants.test.ts` — **three** sites in TC-GWIRE-002: the step
     count `16` (line 117), the `steps.slice(0, NAMED_CHECKS.length)` equality with the five
     named checks (line 118), and `not.toContain("scripts/gate/")` (line 119).
  2. `tests/gate/gate-wiring-invariants.test.ts` — **one** site in TC-GWIRE-005 (lines
     279–290): the tool's non-builtin import set must stay exactly `["yaml"]` (line 283).
     This pin is **not** to be touched: the runner must **spawn** the pre-check, never import
     it, so the tool gains no relative import and no build-coupled dependency.
  3. `tests/checks/privacy-ci-wiring.test.ts` — `AGGREGATE` (line 29).
  4. `tests/checks/ci-checks.test.ts` — the main literal (lines 705–707) **and** the GH-422
     seat-binding block (lines 841–878), whose `without` list (lines 861–877) enumerates the
     exact 15 remaining steps.
  5. `tests/checks/license-ci-binding.test.ts` — `PINNED_CHECK` (line 21).
  6. `tests/checks/milestone-gate.test.ts` — TC-GATE-001 (lines 30–67): the first-five slice
     (34–38), `parts[NAMED_CHECKS.length]` as the allowlist tripwire (41),
     `memoryIndex === NAMED_CHECKS.length + 1` (43), the six `memoryIndex + n` member
     assertions (44, 48, 49, 50, 55, 56), and `parts.length === 16` (66). Inserting the
     pre-check at index 3 moves the tripwire and memory indices by one and breaks the slice, so
     the slice, the tripwire index, the `memoryIndex` expectation and the count must each be
     re-derived. The six `memoryIndex + n` member assertions need **no** edit: they are
     expressed relative to `memoryIndex` and follow the shifted index.
- `scripts/checks/script-surface.ts` and
  `tests/checks/id-prefix-register-binding.test.ts` assert order only, so they stay satisfied
  as long as lint → format:check → typecheck → test → check:boundaries keeps its order and no
  alternate aggregate appears.

**Steps**:

1. Read `scripts.check` and assert it equals the new literal in all the equality pins (3, 4,
   5 above): each suite's own equality assertion is the pin; this case asserts those literals
   are **identical to each other and to the manifest**, so a partial re-pin fails.
2. Assert the structural pins moved consistently with the literal:
   - both count assertions read `17` (site 1 line 117, site 6 line 66);
   - the two **first-five slice** equalities (site 1 line 118, site 6 lines 34–38) were
     **replaced by order assertions over all parts**. They cannot survive as written: the
     pre-check step sits at index 3, is not one of the five named checks, and the slice
     requires `parts[i]` to contain `NAMED_CHECKS[i]`, so any insertion before `pnpm test`
     breaks both. The replacement must still assert the five named checks' relative order and
     the pre-check step's position before `pnpm test`.
   - in `milestone-gate`, the allowlist-tripwire index and the `check:memory` index shift by
     one (`parts[NAMED_CHECKS.length + 1]` and `memoryIndex === NAMED_CHECKS.length + 2`); the
     six `memoryIndex + n` member assertions (lines 44, 48, 49, 50, 55, 56) need **no** edit,
     because they are expressed relative to `memoryIndex` and follow the shifted index;
   - the GH-422 `without` list (site 4) carries 16 entries including the pre-check step at its
     real index.
3. Assert the intent behind those numbers, not only the numbers: the pre-check step is
   present once, before `pnpm test`; the five named checks are in order; the aggregate contains
   neither `scripts/gate/` nor any bypass token; the exports-parity tail and every pre-existing
   invariant step are still present by name.
4. Assert the import pin is **unchanged**: the runner's non-builtin imports are still exactly
   `["yaml"]`, i.e. the pre-check is spawned, not imported (site 2). A re-pin that adds an
   import of the pre-check module fails here.
5. Assert `script-surface` validates (`validate(ROOT)` is `[]`) and that no alternate
   aggregate script exists.
6. Assert the previous count-based assertions were replaced, not deleted: the
   `gate-wiring-invariants` and `milestone-gate` sources still assert a step count, still
   assert the aggregate has no `scripts/gate/`, and their order assertions now name the
   pre-check step's position relative to `pnpm test` (the first-five slice was superseded by
   the order assertion, not dropped).
7. Mutation probe: remove the pre-check step from a copy of the literal and assert the order
   assertion fails; insert it after `pnpm test` and assert it fails; add an import of the
   pre-check module to the tool's source copy and assert the `["yaml"]` pin fails.

**Expected Outcome**:

- Six assertion groups in five suites move together to 17 steps, pre-check before the test
  step, no lost invariant, and the import pin still reads `["yaml"]`.
- A mutation that moves or drops the step, or that replaces the spawn with an import, is
  caught by name.

---

#### TC-CHGSET-058 - No CI job changes and both pre-check jobs still fetch the base

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-3, AC-F3-2, NG-4, RSK-8, A-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/changeset-precheck-wiring.test.ts`
**Tags**: @backend, @gate

**Steps**:

1. Assert the job set is exactly `[...TS_JOBS, ...BASH_JOBS]` (no job added, removed,
   renamed or reordered) — the pre-check rides the existing aggregate invocation.
2. Assert `ts-aggregate` still contains `pnpm check` and still contains a
   `git fetch --no-tags origin main-tools` step, and that `ts-test` still does too, since
   the pre-check now runs on both paths and would otherwise answer `cannot-classify` in CI.
3. Assert neither job carries `continue-on-error` and neither gains a `|| true`.
4. Assert no `.github/workflows/**` diff is needed: the workflow file is only read.

**Expected Outcome**:

- CI topology unchanged (`NG-4`), and the base-fetch precondition that makes the new step
  reachable in CI is pinned, so a later cleanup cannot silently turn every CI lane into
  exit `2`.

**Group E — lifecycle guidance**

Declared phrase contract (P1) for every case in this group — the **same stable phrase the two
conformance pins use**, not a second wording: the literal
`changeset before the first gate run`, matched case-insensitively as a substring. The
implementation lands a sentence that contains it, e.g. "Add the delivery's changeset before
the first gate run." The same literal is the pin in `DOC_REQUIREMENTS` (doc-conformance) and
in `tests/fixtures/prompt-inventory/lifecycle.json` (prompt-conformance), so a reworded
phrase fails in three independent places rather than one (TC-CHGSET-063).

#### TC-CHGSET-060 - The four `.opencode` surfaces carry the ordering rule

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, AC-F4-1, NFR-9, DEC-5
**Test Type(s)**: Documentation
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-lifecycle-guidance.test.ts`
**Tags**: @backend, @docs

**Steps**:

1. Read `.opencode/agent/coder.md`, `.opencode/command/run-plan.md`,
   `.opencode/command/check.md`, `.opencode/command/check-fix.md`.
2. Assert each contains P1.
3. Assert `.opencode/agent/runner.md` does **not** carry P1 (DEC-5: `@runner` is not a
   guidance home), so the rule is not duplicated into the neutral executor.
4. Assert the delivery-phase prompt keeps its existing required phrases (`commit`,
   `phase complete`, `blockers publish`, `pm-notes`) — the edit adds, it does not replace.

**Expected Outcome**:

- Four sources carry the rule; `@runner` does not; no existing prompt obligation is lost.

---

#### TC-CHGSET-061 - The generated Claude plugin carries the same instruction

**Scenario Type**: Integration
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, AC-F4-1, NFR-9, RSK-4
**Test Type(s)**: Documentation
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-lifecycle-guidance.test.ts`
**Tags**: @backend, @docs

**Steps**:

1. Read `.ados-claude/agents/coder.md`, `.ados-claude/skills/run-plan/SKILL.md`,
   `.ados-claude/skills/check/SKILL.md`, `.ados-claude/skills/check-fix/SKILL.md`.
2. Assert each contains P1 and each carries its `GENERATED FILE` header naming the
   corresponding `.opencode` source (the delivered header contract), so a hand-edited
   generated file is detectable.
3. Assert the generated set is byte-consistent with a fresh build **by relying on CI**:
   assert the `verify-claude-build` job exists and runs
   `./scripts/build-claude-plugin.sh`, and record in the execution log that the local
   `scripts/build-claude-plugin.sh` was run before the gate (the CI job is the authority).

**Expected Outcome**:

- The generated plugin carries the same instruction as its source, and the currency check
  that keeps them in step is still wired.

---

#### TC-CHGSET-062 - The human guide's `### 6) delivery` section states the order

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, AC-F4-1
**Test Type(s)**: Documentation
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-lifecycle-guidance.test.ts` (asserts against `doc/guides/change-lifecycle.md`)
**Tags**: @docs

**Preconditions**:

- Phrase contract P1 (group E): the literal `changeset before the first gate run`, matched
  case-insensitively as a substring — the same literal the two conformance pins use.
- `AC-F4-1` (corrected specification) states the guide carry the statement **"exactly once
  inside `### 6) delivery` and not in its `**Delivery mode**` block"**. The case asserts both
  clauses; they are the two counts below.
- Window A — the **`### 6) delivery`** section of `doc/guides/change-lifecycle.md` (the
  heading currently at line 301), from that heading to the next `### ` heading. This is the
  "delivery phase" the spec names in `F-4`, `AC-F4-1`, §16 and Flow 5, and the reading
  TDR DC-5 records.
- Window B — the block introduced by the literal `**Delivery mode**` earlier in the same
  guide, from that marker to the next `### ` heading. The spec excludes this block, so the
  case asserts its absence there rather than remaining silent.

**Steps**:

1. Read `doc/guides/change-lifecycle.md`.
2. Locate window A (`### 6) delivery` heading to the next `### ` heading) and window B (the
   `**Delivery mode**` marker to the next `### ` heading); slice both.
3. Assert P1 occurs **exactly once** inside window A.
4. Assert P1 occurs **zero times** inside window B — the exclusion clause of
   `AC-F4-1`. Zero is the assertion: a single occurrence there fails.
5. Assert the phrase is not present only in a negated context: assert the sentence
   containing it does not also contain `do not add` / `never add` — so the guidance cannot be
   satisfied by a sentence that tells a lane not to add it.
6. Assert the two counts are reported in the failure message (`window A: n, window B: n`) so a
   failure states which clause of the AC broke.

**Expected Outcome**:

- The mirror a human reads states the same order as the prompts, inside the `### 6) delivery`
  section, exactly once (clause 1).
- The `**Delivery mode**` block does not carry the statement at all (clause 2).
- Both counts are asserted, so the case matches `AC-F4-1` in both directions: it fails if the
  sentence is missing from the phase section, duplicated there, or placed in the block.

**Notes**: DoR iteration 1 corrected this case twice: the first draft asserted the phrase in
`**Delivery mode**` and asserted `### 6) delivery` carried zero occurrences, which forbade the
AC's own reading; the corrected specification now states both clauses explicitly, so the case
asserts one occurrence in the phase section and zero in the block.

---

#### TC-CHGSET-063 - The conformance tables are re-pinned without weakening existing pins

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-4, AC-F4-1, NFR-9, RSK-5
**Test Type(s)**: Documentation
**Automation Level**: Automated
**Target Layer / Location**: in-place edits to `tests/checks/doc-conformance.test.ts` and `tests/fixtures/prompt-inventory/lifecycle.json`
**Tags**: @docs

**Steps**:

1. Assert `DOC_REQUIREMENTS`' `doc/guides/change-lifecycle.md` row contains P1 **and** still
   contains all nine delivered required phrases (the existing list is a floor, not a
   replacement).
2. Assert `lifecycle.json` has `required` entries containing P1 for
   `.opencode/agent/coder.md`, `.opencode/command/run-plan.md`,
   `.opencode/command/check.md`, `.opencode/command/check-fix.md`, and that every
   pre-existing entry and phrase is still present (no phrase removed).
3. Run both conformance entry points in-process (`scanAllPrompts(ROOT)` and the
   `DOC_REQUIREMENTS` loop) and assert zero findings.

**Expected Outcome**:

- Both tables gain the pin; no existing phrase, entry or page is dropped; the delivered
  conformance checks are green.

---

#### TC-CHGSET-064 - Removing the phrase from a temp copy is caught

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-4, AC-F4-1
**Test Type(s)**: Documentation
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-lifecycle-guidance.test.ts`
**Tags**: @docs, @mutant

**Steps**:

1. Take the live `coder.md` text, remove P1, and evaluate the same containment predicate
   the case uses for the source set: assert it reports a missing phrase naming `coder.md`.
2. Repeat for the generated `coder.md` and for the guide's delivery-phase window.
3. Assert the unmodified texts report zero violations (non-vacuity guard).

**Expected Outcome**:

- Each of the three pins fails by name when its phrase is removed; the live tree passes.

**Group F — this change's own release intent**

#### TC-CHGSET-070 - This delivery's changeset is exactly one, five packages, minor, with a body

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-6, AC-F2-2, NFR-10, RSK-9
**Test Type(s)**: Manual
**Automation Level**: Semi-automated
**Target Layer / Location**: execution-log entry in §10; executed by running the delivered suite at the lane's gate
**Tags**: @release, @delivery-time

**Preconditions**:

- The change has already added its changeset, **before its first gate run** (F-6/RSK-9).
  This case cannot pass on a branch that has not added it; it is the delivery-time
  confirmation, not a pre-delivery gate.

**Steps**:

1. At the lane's gate, run
   `bun test tests/checks/privacy-release.test.ts -t "TC-RELEASE-001"`.
2. Assert exit `0` and that the run reports all four TC-RELEASE-001 cases passing.
3. Read the added changeset and assert the five fixed-group packages at `minor` and a
   non-empty body naming the docs-only/missing-changeset distinction and the pre-check.
4. Record the command, the result and the added changeset's path in §10.

**Expected Outcome**:

- Exactly one added changeset with the five fixed-group packages at `minor` and a body.
- Pre-existing changesets are byte-identical.

**Notes / Clarifications**:

- This is deliberately **not** a permanent tree invariant. It asserts a diff against a
  moving base (`origin/main-tools...HEAD`), which the testing strategy forbids in permanent
  suites (`.ai/rules/testing-strategy.md`, "Invariant-test authoring"); spec `A-5` keeps the
  delivered suite's moving-base role at the gate, so the assertion stays in the suite and is
  *exercised at gate time* rather than re-implemented permanently. Permanent shape
  invariants live in TC-CHGSET-042 and -071.

---

#### TC-CHGSET-071 - `install-lifecycle-minor.md` stays a valid five-package minor changeset

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-5, AC-F2-2, NFR-10, NG-2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-release-verdict.test.ts` (read-only live-tree arm)
**Tags**: @release

**Preconditions**:

- No assumption about this delivery's docs-only or missing-changeset state: the case reads
  only files that exist in the tree on any state.

**Steps**:

1. Read `.changeset/install-lifecycle-minor.md` from the live tree.
2. Assert `validateChangeset(text)` is `[]` (five packages, all `minor`, no testkit, non-empty
   body) — the shape half of `NFR-10`.
3. Assert the file is not listed as added or modified by
   `git status --porcelain -- .changeset/install-lifecycle-minor.md` — a tree-local check, so
   this delivery has not edited it. If `git status` cannot run, the case fails with a message
   naming the failure (never silently passes).

**Expected Outcome**:

- The delivered changeset keeps its shape, and this delivery adds no edit to it.

**Notes / Clarifications**:

- **No moving-base read.** An earlier draft compared the file's bytes to
  `git show MERGE_BASE:…`. That is a diff against a moving base inside a permanent suite,
  forbidden by `.ai/rules/testing-strategy.md` ("Invariant-test authoring"), and it
  contradicted this case's own tree-invariant framing. It is also redundant: byte identity of
  every pre-existing changeset remains the release suite's rule (`F-5`, `NFR-10`), enforced
  in the battery at the gate, and evidenced at delivery time by TC-CHGSET-070 and -072. This
  case therefore asserts only what a permanent tree read can: the file's shape and that the
  working tree does not carry an edit to it.

---

#### TC-CHGSET-072 - `gh-424-gate-battery-durations-minor.md` is pre-existing, not added

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: Important
**Related IDs**: F-6, AC-F2-2, NG-3
**Test Type(s)**: Manual
**Automation Level**: Semi-automated
**Target Layer / Location**: execution-log entry in §10
**Tags**: @release, @delivery-time

**Steps**:

1. Run `git log --oneline -- .changeset/gh-424-gate-battery-durations-minor.md` and assert the
   introducing commit is an ancestor of the merge base (it is on the base tip).
2. Assert the file is present in `git ls-tree MERGE_BASE -- .changeset/`, so it is
   pre-existing.
3. Record the evidence line in §10.

**Expected Outcome**:

- GH-424's changeset is not re-delivered or re-attributed; the change's own exactly-one set
  excludes it.

**Group G — dependency and hermeticity floor**

#### TC-CHGSET-080 - No new dependency, unchanged lockfile, no non-builtin import

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F5-1, NFR-8, NG-5
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/changeset-classification.test.ts` (import scan) + `tests/gate/changeset-precheck-wiring.test.ts` (manifest)
**Tags**: @backend

**Steps**:

1. Assert `package.json` `devDependencies` keys are exactly the delivered
   `DELIVERED_DEV_DEPENDENCIES` set (the list already pinned by
   `tests/gate/gate-wiring-invariants.test.ts`), and that `dependencies` is undefined.
2. Assert the lockfile importer set and the root importer's devDependency set are unchanged.
3. Collect the import specifiers of the classification module
   (`scripts/checks/changeset/classification.ts`) and the pre-check entry
   (`scripts/checks/changeset-precheck.ts`) and
   assert every specifier is either `node:*`, relative, or one of the already-pinned
   packages; assert none contains `dist/` and none is `@delivery-os/` (the pre-check must not
   depend on built workspace output, or it would need a build before the gate — which would
   break NFR-1's no-build measurement).

**Expected Outcome**:

- Zero new dependencies, unchanged lockfile, no build-coupled import.

## 6. Environments and Test Data

**Environment**: local developer host and the existing CI `ts-test` / `ts-aggregate` jobs.
No staging, no service, no network, no credential, no `$HOME` read.

**Modules under test and their suites** — `scripts/checks/changeset/classification.ts` (the
classification core, exercised by `tests/checks/changeset-classification.test.ts` through the
`CLASSIFICATION_MODULE` constant) and `scripts/checks/changeset-precheck.ts` (the CLI entry,
exercised by `tests/checks/changeset-precheck.test.ts`). The core is imported in-process; the
entry is spawned as a child process. Neither is imported from built output.

**Fixture roots** — every fixture is created with `mkdtempSync` under the repository scratch
root `REPO_ROOT/tmp/tmpdir/` (the `TMPDIR=$PWD/tmp/tmpdir` convention recorded in the pm-notes,
matching `tests/gate/battery-durations-run.test.ts`'s `gate-424-` prefix style; prefix these
`gate-423-`). Reasons: the directory is git-ignored and excluded from Bun discovery
(`bunfig.toml` excludes `tmp/**`), it is removed in a `finally` with
`rmSync(root, { recursive: true, force: true })`, and it keeps every write inside one
declared root. No case writes outside its fixture root (the only reads of the real tree are
read-only, named below).

**Hermetic reproduction helper** — `tests/checks/changeset-support.ts` (never named
`*.test.ts`), modelled on `tests/checks/privacy-support.ts`:

```text
createReleaseRepo({ committed, branchChanges, changesets, working, untracked, advanceBase,
                    remoteBase })
  → { root, write, git, runPrecheck(args, env), cleanup }
```

It performs `git init`, sets `user.email`/`user.name` to `fixture@example.invalid`, commits a
baseline on `main`, creates the branch commits, optionally advances `main` after the branch
cut (TC-CHGSET-031), and writes `.gitignore` (`tmp/`, `node_modules/`, `.ai/local/`). It never
copies this repository's `.git` and never reads this repository's branch state for a
classification case.

The same helper takes an option that also points `refs/remotes/origin/main-tools` at the
baseline commit, for the one case that exercises the **production default anchor** with no
`--base` argument (TC-CHGSET-054, placement reading N2). Every other fixture passes `--base`
explicitly (`main` or its own baseline ref), so the default is exercised in exactly one place.

**Live-tree reads** (read-only, no writes, no state assumption):

| Case | Read |
|---|---|
| TC-CHGSET-071 | `.changeset/install-lifecycle-minor.md`, `git status --porcelain -- .changeset/install-lifecycle-minor.md` |
| TC-CHGSET-057 / -058 | `package.json`, `.github/workflows/ci.yml` |
| TC-CHGSET-060…-064 | `.opencode/**`, `.ados-claude/**`, `doc/guides/change-lifecycle.md`, the two conformance tables |
| TC-CHGSET-042 | `tests/checks/privacy-release.test.ts` (source read, to prove no rule was dropped) |

**Test data classes**:

- Path strings (§5.2 group A) — pure values, no filesystem.
- Changeset texts — five valid and four deliberately wrong-shaped strings, held in the
  suite (not in `tests/fixtures/**`, to avoid the fail-open battery cost).
- Git fixtures — a handful of tiny repositories; total fixture bytes are trivial and
  creation cost is one `git init` plus 3–6 commits per case.

**Isolation**: each case creates and removes its own root; no case shares a root with
another; no case mutates the repository tree; the two latency/process cases reuse their own
fresh fixture rather than a shared one, so a failure in one cannot perturb the other's timing.

## 7. Automation Plan and Implementation Mapping

| TC ID | Test file | Status | Notes |
|---|---|---|---|
| 001–013 | `tests/checks/changeset-classification.test.ts` (new) over `scripts/checks/changeset/classification.ts` | To Implement | Pure core + case table + mutants; imports `CLASSIFICATION_MODULE` (TR-1) and reuses `mutateArrowFunction` from `privacy-support.ts` (TR-4). The core sits in a subdirectory because `scripts/checks/ci-topology.ts` requires top-level `scripts/checks/*.ts` basenames to be aggregate- or CI-invoked. |
| 020–031 | `tests/checks/changeset-precheck.test.ts` (new) | To Implement | Uses `createReleaseRepo`; spawns the pre-check by absolute script path with `process.execPath`. |
| 040–046, 071 | `tests/checks/changeset-release-verdict.test.ts` (new) | To Implement | Imports the delivered `parseChangeset` / `validateChangeset` / `preExistingViolations` and the new pure verdict (TR-2). |
| 050–058 | `tests/gate/changeset-precheck-wiring.test.ts` (new) | To Implement | Imports `runBattery`, `TIMING_FLAGS`, `TIMING_PATH_RELATIVE`, `NAMED_CHECKS`, `validate as validateScriptSurface`; reuses `childGreen`/`childRed` fixtures from `tests/fixtures/gate/scripts/`. |
| 060–062, 064 | `tests/checks/changeset-lifecycle-guidance.test.ts` (new) | To Implement | Holds the single P1 constant, the four source + four generated paths, and the two guide windows the corrected AC-F4-1 names: one occurrence inside `### 6) delivery`, zero inside `**Delivery mode**`. |
| 063 | `tests/checks/doc-conformance.test.ts`, `tests/fixtures/prompt-inventory/lifecycle.json` | Existing – Update | Add P1 to the `change-lifecycle.md` row; add `check.md`/`check-fix.md` inventory entries and P1 to `coder.md`/`run-plan.md`. |
| 042 (source pin) | `tests/checks/privacy-release.test.ts` | Existing – Update | Adopt the pure verdict (TR-2) in the TC-RELEASE-001 escape; keep the five guarantees and the `changesets-group` case. |
| 052–053 (seam) | `scripts/gate/battery-durations.ts` | Existing – Update | Add the optional `preCheck` seam (TR-5); wire the real pre-check in `runRunCommand`, not in `runBattery`'s defaults, so `TC-RUN-001…008` stay green. |
| 055–057 | `tests/gate/gate-wiring-invariants.test.ts` | Existing – Update | Step count 16 → 17 (line 117); replace `steps.slice(0, NAMED_CHECKS.length)` equality (line 118) with an order assertion plus the pre-check's position relative to `pnpm test`; keep `not.toContain("scripts/gate/")` (line 119); leave TC-GWIRE-005's `["yaml"]` import pin (line 283) untouched — the runner spawns, never imports, the pre-check. |
| 057 | `tests/checks/privacy-ci-wiring.test.ts` | Existing – Update | Re-pin `AGGREGATE` (line 29). |
| 057 | `tests/checks/ci-checks.test.ts` | Existing – Update | Re-pin the main literal (lines 705–707) **and** the GH-422 block's `without` list (lines 861–877), which must gain the pre-check step at its real index. |
| 057 | `tests/checks/license-ci-binding.test.ts` | Existing – Update | Re-pin `PINNED_CHECK` (line 21). |
| 057 | `tests/checks/milestone-gate.test.ts` | Existing – Update | TC-GATE-001: replace the first-five slice (lines 34–38) with an order assertion, shift the allowlist-tripwire index (line 41) and `memoryIndex` (line 43) by one, and move `parts.length` 16 → 17 (line 66). |
| 070, 072 | §10 execution log | Manual / delivery-time | Run the delivered suite at the gate; record evidence. |

**Execution commands**

```bash
bun test tests/checks/changeset-classification.test.ts
bun test tests/checks/changeset-precheck.test.ts
bun test tests/checks/changeset-release-verdict.test.ts
bun test tests/gate/changeset-precheck-wiring.test.ts
bun test tests/checks/changeset-lifecycle-guidance.test.ts
bun test tests/checks/privacy-release.test.ts -t "TC-RELEASE-001"
pnpm check        # the gate; the new suites ride the existing battery
```

**Affected-tests map** (`scripts/gate/affected-tests.yaml`): **no new entry is required.**
A new file under `scripts/checks/` is placed by the existing `scripts/checks/` →
`["tests/checks"]` prefix; the new suites are `*.test.ts` and self-select; the new support
module (`tests/checks/changeset-support.ts`) and any `tests/fixtures/**` change are unplaced
and therefore fail open to the whole battery, which is the desired safe default. If the
delivery instead places the classification core under `packages/`, the `packages/` prefix
covers it. A **new top-level area** would need an entry; this change creates none.

**Runtime class and placement**: none of the new cases writes outside a temp root, none
spawns a build, and only three spawn a process beyond its own file: the CLI-contract group
(two to five short `bun` invocations per case), the latency case (four invocations), and the
process-level wiring case (two). Estimated added battery time: well under 10 s, so no new
aggregate step, no new CI job, and no re-balancing of the battery.

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

| ID | Risk | Mitigation in this plan |
|---|---|---|
| TRSK-1 | The classification cases accidentally read the live branch and become order-dependent | TR-1 forbids git reads in the pure entry; every classification case builds its own `createReleaseRepo`; the only live-tree classification read is TC-CHGSET-071, which asserts a file's shape and bytes, not a verdict about this branch. |
| TRSK-2 | The latency case flakes on a loaded host (RSK-1) | One known-good warm-up, three sequential timed samples, a 1 000 ms bound with roughly an order of magnitude of headroom, and all three values printed on failure. No retry, no minimum-of-N, no widened tolerance. |
| TRSK-3 | The `runBattery` pre-check seam breaks the delivered `TC-RUN-001…008` cases, which run against non-git scratch roots | TR-5: production wiring lives in the `run` command path; `runBattery` takes the seam as an option. TC-CHGSET-050 asserts the seam behaviour without a repository; TC-CHGSET-054 asserts the production wiring at process level. |
| TRSK-4 | A partial re-pin leaves one of the aggregate pins stale and only one suite catches it — the six groups live in five suites, and the `ci-checks` GH-422 block and the `milestone-gate` count/position pins break on the same edit | TC-CHGSET-057 asserts the equality literals are mutually identical **and** equal to the manifest, and asserts the structural groups (counts, first-five slice, `parts[5]`/`memoryIndex`, the GH-422 `without` list) moved consistently, so any one-sided edit fails here as well as in the stale suite. It also asserts the TC-GWIRE-005 `["yaml"]` import pin is unchanged, so a re-pin cannot quietly replace the spawn with an import. |
| TRSK-5 | The new aggregate step makes CI's `ts-test`/`ts-aggregate` answer `cannot-classify` because the base is not fetched (RSK-8) | TC-CHGSET-058 pins the base-fetch step in both jobs as a wiring precondition. |
| TRSK-6 | The mutation probes drift from the delivered module shape and silently test nothing | The probes import the module by the same `CLASSIFICATION_MODULE` constant and assert the unmutated module passes the same table (non-vacuity in TC-CHGSET-010/011/012/064). |
| TRSK-7 | The new files trip an existing tree invariant (`new-code-naming`, `namespace-tree`, `script-surface`) | The declared names contain none of the retired tokens; the delivery runs `new-code-naming`, `namespace-tree` and `script-surface` before the gate and TC-CHGSET-057 re-asserts `script-surface`. |
| TRSK-8 | A fixture named `*.test.ts` in this repository would be discovered as a suite | Fixtures are created inside temp repositories at run time; the only `*.test.ts` written is inside the temp repo of TC-CHGSET-054, which is not in this repository's discovery root. |

### 8.2 Assumptions

- **TA-1** — "Reference host" is defined in TC-CHGSET-028 as the developer or lane host that
  runs the gate battery (the host the case executes on), not "any host" and not a
  GitHub-hosted runner. The case measures the pre-check child process's wall clock against the
  1 000 ms bound on that host; a CI run that fails the bound is re-measured on the reference
  host and escalated as a host finding, and the bound is never widened. That the reference
  host is representative of a developer host is spec assumption `A-4`.
- **TA-2** — The classification entry and the pre-check entry are exported/pathed as declared
  in TR-1/TR-3. If the delivery plan chooses different names, each suite's single constant
  moves; nothing else in this plan changes.
- **TA-3** — `AC-F2-1`/`AC-F2-3` are observable only if the release suite's presence rule is
  a pure function (TR-2). Without it the only observation would be a full live suite run,
  which is not hermetic and not attributable.
- **TA-4** — The changed-path set is derived from git such that a rename contributes both
  endpoints. Spec revision 1.1 states this contract in `F-1` (both endpoints, or a deletion
  plus an addition when rename detection is disabled), so the requirement is the spec's, and
  TC-CHGSET-009 asserts it rather than imposing it.
- **TA-5** — Paths outside the declared classes are release-affecting **by design**, so
  `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md` and `.gitignore` require a changeset. This is
  DEC-1's stated default, not an oversight; it is asserted (TC-CHGSET-007) so a future
  "convenience" exemption must be a reviewed edit.
- **TA-6** — A delivery that only edits pre-existing changesets is classified
  documentation-only and fails the suite's byte-identity rule. This is the intended division
  of responsibility (TC-CHGSET-045), not a contradiction.
- **TA-7** — `runBattery`'s production pre-check is wired on the `run` command path (TR-5),
  which keeps the delivered `TC-RUN-*` cases valid. If it is instead defaulted inside
  `runBattery`, those eight delivered cases must be given an explicit satisfied seam in the
  same change — a decision for the delivery plan, declared here so it is not discovered as a
  regression.
- **TA-8** — `.changeset/gh-424-gate-battery-durations-minor.md` is on the base tip
  (pm-notes, 2026-12-02) and is therefore pre-existing for this change.

### 8.3 Open Questions

| ID | Question | Blocking? | Owner |
|---|---|---|---|
| OQ-1 | **Spec gap — RESOLVED in spec revision 1.1.** `F-1`/`§5.1` did not state how a rename is represented, nor whether both endpoints or only the destination enter the changed-path set. Revision 1.1 states it: a deletion contributes one changed path at the deleted path and is classified like any other; a rename contributes **both** endpoints (or appears as a deletion plus an addition when rename detection is disabled), so a cross-boundary rename is release-affecting. TC-CHGSET-008 and TC-CHGSET-009 now assert the spec's contract instead of imposing one. | **Resolved** — no blocker; `@readiness-reviewer` verifies the cases cite the contract. | `@spec-writer` (resolved) / `@test-plan-writer` (aligned) |
| OQ-2 | **Spec gap — RESOLVED in spec revision 1.1.** `F-1`'s path-order clause had no AC of its own. Revision 1.1 folds it into `AC-F5-1`, which now requires the same classification and states that classification is independent of the order in which the changed paths are presented. TC-CHGSET-013 proves that clause directly. | **Resolved** — folded into AC-F5-1. | `@spec-writer` (resolved) / `@test-plan-writer` (aligned) |
| OQ-3 | **Spec path error — CLOSED in spec revision 1.1.** Appendix A named `scripts/checks/privacy-release.test.ts`; the suite lives at `tests/checks/privacy-release.test.ts`. Revision 1.1 corrects the example. Classification was never affected. | **Closed** — corrected in the spec; nothing remains for this plan. | `@spec-writer` (closed) |
| OQ-4 | **Latency measurement inside the battery.** `NFR-1` is a wall-clock assertion inside the battery. Corrected premise: `bunfig.toml` sets no concurrency option, so Bun runs test files **sequentially** in one process — there is no same-pool parallelism to attribute a flake to. The residual risk is CPU contention from other processes on the host running the battery. The plan keeps the bound, the warm-up and the evidence contract, defines the reference host (TC-CHGSET-028, TA-1), and routes a CI failure to a re-measure on that host rather than a widened tolerance. If the gate wants isolation, the delivery plan can move the case to a separately-run file — an implementation choice, not a contract change. | No | `@plan-writer` |
| OQ-5 | **AC-F3-2's end-to-end observation.** The real aggregate's test step cannot be executed in-suite. The plan decomposes the AC into structural position (055), `&&` stop semantics (056) and the runner's own no-spawn (050/054). If the readiness gate requires a real aggregate run, it can only be a delivery-time obligation. | No (decomposition declared) | `@readiness-reviewer` |
| OQ-6 | **Count discrepancy — CLOSED.** The pm-notes record (2026-12-02, phase 2) said "15 acceptance criteria"; the spec's §17 table defines **14**, and the pm-notes record has been corrected to 14. This plan covers all 14. | **Closed** — pm-notes corrected; the AC count is 14. | `@pm` (closed) |

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.0 | 2026-12-02 | `@test-plan-writer` | Initial test plan for GH-423: 50 cases across classification, pre-check contract, release-suite adoption, wiring, lifecycle guidance and own release metadata; the five declared testability requirements (pure classification, pure verdict, one declared entry, case table as data, runner seam + production wiring in the command path); the hermetic-fixture strategy; the latency measurement contract; the four-literal re-pin; four recorded gaps (rename semantics, the order-independence clause without an AC, the Appendix A path error, and the pm-notes AC count discrepancy). |
| 1.1 | 2026-12-02 | `@test-plan-writer` | Aligned to spec revision 1.1 without changing case ids, the case count, the latency contract, the fixture strategy, the four aggregate literals or the AC coverage matrix. TC-CHGSET-008 now asserts the spec's deletion contract (one changed path at the deleted path, classified like any other); TC-CHGSET-009 asserts the spec's rename contract (both endpoints, or a deletion plus an addition, so a cross-boundary rename is release-affecting) and adds a `doc → scripts` pair; TC-CHGSET-013 cites AC-F5-1's path-order clause as the criterion it proves; TA-4 restates the rename contract as the spec's; OQ-1 and OQ-2 marked Resolved, OQ-3 and OQ-6 marked Closed, OQ-4 and OQ-5 unchanged; §1.2 records that no spec gap remains blocking. |
| 1.2 | 2026-12-02 | `@test-plan-writer` | Reconciled with the implementation plan's placement readings N1–N4 (the plan's placement-note set is N1–N5; N5 is DEC-6 wording and is out of scope here). TR-3 now states the resolved default anchor precisely: `origin/main-tools`, the delivered suite's anchor and the ref both CI jobs fetch, because a local-branch-only default would answer `cannot-classify` in CI, with fixtures passing `--base` explicitly (N4). TC-CHGSET-054 now requires a `refs/remotes/origin/main-tools` ref at the fixture baseline and spawns the entry with no `--base`, so it exercises the production default (N2). TC-CHGSET-056 now states its real method: a recording `pnpm` stub (exit 0) satisfies the three prefix steps while the pre-check step runs the real entry, and the recorder plus the absent sentinel prove the `&&` stop with the pre-check's own code and message (N3). TC-CHGSET-062 now names the `**Delivery mode**` block as the asserted window, asserts the LAST occurrence of P1, and asserts exactly one occurrence there and none in `### 6) delivery`; the group-E phrase contract now names the two conformance pins it shares (N1). §2 line anchors corrected: `AGGREGATE` at line 29, `PINNED_CHECK` at line 21. Case ids, the 50-case count, the AC coverage matrix, the latency contract and the fixture strategy are unchanged. |
| 1.3 | 2026-12-02 | `@test-plan-writer` | Closes the four findings of DoR iteration 1 (NOT_READY). (1) major, cross-artifact: TC-CHGSET-062 is re-cut to the `### 6) delivery` section — the window is that heading to the next `### ` heading, with exactly one occurrence of P1 inside it — and, because the corrected AC-F4-1 now states the exclusion, zero occurrences inside the `**Delivery mode**` block; the earlier reading (phrase in the block, zero in the phase section, per plan N1) is superseded. (2) critical, plan/code-area coverage: TC-CHGSET-057 now covers six assertion groups in five suites — `gate-wiring-invariants` (step count, first-five slice, no-`scripts/gate/`, plus TC-GWIRE-005's `["yaml"]` import pin, which must stay untouched because the runner spawns rather than imports the pre-check), `privacy-ci-wiring`, `ci-checks` (main literal **and** the GH-422 exact 15-step list), `license-ci-binding`, and `milestone-gate` (first-five slice, `parts[NAMED_CHECKS.length]` tripwire, `memoryIndex`, `parts.length`); the two first-five slices are re-derived as order assertions because any insertion before `pnpm test` breaks them, and the milestone indices shift by one. (3) minor: TC-CHGSET-071 drops the moving-base byte comparison to `MERGE_BASE`, keeping the shape assertion and a tree-local `git status` check; byte identity stays the suite's gate-time rule and TC-CHGSET-070/-072's delivery-time evidence. (4) minor: the reference host is now defined (developer/lane host running the battery; the case spawns the pre-check as a child and measures that child), the CI escalation route is stated, and OQ-4's premise is corrected (`bunfig.toml` sets no concurrency; Bun runs files sequentially, so the residual risk is host CPU contention). Case ids, the 50-case count, the 14-AC coverage matrix, the latency bound and the aggregate pin set (six groups in five suites) are unchanged. |
| 1.4 | 2026-12-02 | `@test-plan-writer` | Closes DoR iteration 2's two items against this plan. (1) critical, shared with the implementation plan: the classification core's path is now `scripts/checks/changeset/classification.ts`, not a top-level `scripts/checks/*.ts` file. `scripts/checks/ci-topology.ts` (lines 341–355) scans top-level entries only and fails any basename the aggregate or a CI job does not name; the core is a library and is never invoked, so it moves into a subdirectory (the `scripts/checks/id-prefix/register-loader.ts` precedent) while the one top-level file this change adds, `scripts/checks/changeset-precheck.ts`, is the aggregate-invoked entry and passes the same scan. The path and the rationale are stated in TR-1 (first naming), TR-3, TR-4, the §2 reference rows (which gained `ci-topology.ts` and the module), the §4 layer row, the §6 module listing, the §7 mapping row, TC-CHGSET-080's import scan and the case preconditions that name `CLASSIFICATION_MODULE`; the test file `tests/checks/changeset-classification.test.ts` is unchanged. (2) nit: TC-CHGSET-054 gains a non-vacuity guard — the satisfied arm must assert the timing scratch file is written and parses with `version` and `files`, so the missing-changeset arm's absent-file signal is meaningful, and the case fails if the satisfied arm cannot write it. (3) consistency correction raised with iteration 2: the delivered `milestone-gate` suite carries **six** relative `memoryIndex + n` member assertions (lines 44, 48, 49, 50, 55, 56), not five — §2's reference row, TC-CHGSET-057's precondition 6 and its step-2 bullet now say six and state those six need no edit because they are expressed relative to `memoryIndex` and follow the shifted index. Case ids, the 50-case count, the 14-AC coverage matrix, the latency contract and the six assertion groups in five suites are unchanged. |
| 1.5 | 2026-12-02 | `@test-plan-writer` | Closes review iteration 1's three test-plan items (F-1, F-3, F-5). (1) F-1: TC-CHGSET-045 gains step 4, driving the live adapter (`liveReleaseVerdict`) over a fixture that modifies, then deletes, a pre-existing changeset with no added one, with a satisfied control arm, so the byte-identity claim is proved on the production path. (2) F-3: TC-CHGSET-030 gains arm D (a non-ASCII path classifies by its class, and a non-ASCII-named added changeset counts) and arm E (an untracked changeset counts, the declared working-tree residual). (3) F-5: TC-CHGSET-027 drops "no arguments" from the malformed list because a bare invocation is the designed default-anchor form, and points that arm at TC-CHGSET-025 arm 2. TC-CHGSET-025 and TC-CHGSET-026 state the cause-specific `cannot-classify` remedy and the no-absolute-path rule. Case ids, the 50-case count, the 14-AC coverage matrix, the latency contract and the six assertion groups in five suites are unchanged. |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|---|---|---|---|
| TC-CHGSET-070 | 2026-12-02 | PASS | `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/privacy-release.test.ts -t "TC-RELEASE-001"` -> 4 pass, 3 filtered out, 0 fail. The added changeset is `.changeset/gh-423-release-gate-docs-only-minor.md`: the five fixed-group packages (`@delivery-os/core`, `@delivery-os/adapters`, `@delivery-os/cli`, `@delivery-os/mcp`, `@delivery-os/opencode`) at `minor`, non-empty body naming the docs-only/missing-changeset distinction and the pre-check. Every pre-existing changeset and `.changeset/config.json` are byte-identical to `origin/main-tools`. |
| TC-CHGSET-072 | 2026-12-02 | PASS | `git log --oneline -- .changeset/gh-424-gate-battery-durations-minor.md` -> `685815437` (`feat(scripts): report per-file test durations and select affected tests`), which `git merge-base --is-ancestor 685815437 origin/main-tools` confirms is an ancestor of the merge base; `git ls-tree origin/main-tools -- .changeset/ \| grep -c gh-424` -> 1. The gh-424 changeset is pre-existing and is not re-delivered. |
| TC-CHGSET-061 (local evidence) | 2026-12-02 | PASS | `./scripts/build-claude-plugin.sh` ran in plan phase 7 and again for the idempotency check; the four generated counterparts (`.ados-claude/agents/coder.md`, `.ados-claude/skills/run-plan/SKILL.md`, `.ados-claude/skills/check/SKILL.md`, `.ados-claude/skills/check-fix/SKILL.md`) carry P1 and their `GENERATED FILE` headers naming the source; the second regeneration was byte-identical. The CI `verify-claude-build` job remains the authority. |
| Post-merge CI verdict | — | OBLIGATION | The `ts-test` and `ts-aggregate` verdict on the opened PR is a review-time obligation (§1.2): it cannot be automated inside the battery, and `ts-test`/`ts-aggregate` are the jobs that exercise the new aggregate step against the fetched base. |
