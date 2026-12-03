---
id: chg-GH-415-test-plan
status: Proposed
version: 1.3
created: 2026-12-03T17:10:00Z
last_updated: 2026-12-03T19:50:00Z
owners: ["Juliusz Ćwiąkalski"]
service: "the install lifecycle family, the OpenCode definitions destination, the install record and status payload, and the shell installer"
labels: [install, definitions, installer, cli, m4]
version_impact: minor
summary: "Prove that one `install` installs the artifact and the 25 agent and 20 command definitions from the running build's verified and clean revision, records revision, names and rollup digest in the existing record, reports current/stale/modified/unknown/absent with a named remedy at read-only cost, never writes or removes a file the product does not ship, and that the shell installer follows main-tools, delegates only to an equal build by a length-independent token prefix, and seeds only before a product exists."
links:
  change_spec: ./chg-GH-415-spec.md
  implementation_plan: ./chg-GH-415-plan.yaml
  testing_strategy: ../../../../.ai/rules/testing-strategy.md
---

# Test Plan - M4-S44: One command installs the product and its agent definitions, and the global install follows the integration branch (M4)

## 1. Scope and Objectives

This plan protects one property: **an installed set of agent and command definitions is provably the running build's revision, and nothing the product does not ship is ever changed or removed.** The change closes the drift the reference host demonstrated (definitions two months older than the binary, every gate green) by making `install` the one writer of both artifact classes, recording the definitions' revision, names, and rollup digest in the existing `install.record.v1` record, and reporting the destination against the running identity from `install status` with the command that repairs it.

The regression risks sit where a plausible implementation is quietly wrong: a source that is "the clone" rather than the running commit (or a commit claim made without a cleanliness claim, which installs a working tree's edits as the build's definitions); a copy rule that follows a symlink, overwrites an adopter's own file, or removes a name the product no longer ships; a record group advanced on a blocked or failed set so status reports a false success; a status read that writes, calls the network, or reports `modified` for an emptied destination instead of `absent`; and a shell installer that installs a stale artifact, seeds definitions behind a managed install or behind foreign content, or hides the branch it used.

The plan is a verification map, not an execution claim: nothing here was run against a new implementation at authoring time, and phase ownership belongs to `chg-GH-415-plan.yaml`, authored in phase 4 after this plan. All 22 acceptance criteria (AC-1..AC-22) are covered by at least one named case; the ticket's four acceptance criteria and five required behaviours each have a traceability row (§3.4); there are no TODO rows and no orphan cases (every case traces to an AC, an F-, an NFR-, a DM-, or a declared risk).

### 1.1 In Scope

- **F-1, the one command**: `install` installs the artifact and the definitions; the definitions step runs after the artifact destination is final and before the record write; the documented cadence becomes pull, build, run that artifact's `install`.
- **F-2, source resolution and honesty**: the running artifact's stable checkout at the running commit **and clean against it**; the recorded `sourceCheckout` fallback under the same two conditions; `unavailable`, `revision-mismatch`, `source-dirty`, and a source with no `*.md`, with nothing written.
- **F-3, destination derivation**: `OPENCODE_GLOBAL_DIR`, else `<home>/.config/opencode`; `agents/` and `commands/`; one derivation on the lifecycle, the shell seed, and the shell uninstaller's removal; `XDG_CONFIG_HOME` not read.
- **F-4, copy rule and preservation**: product names only, identical content not written, per-file staged rename, symlinks and directories not followed or replaced (`blocked`), nothing removed, non-product names never touched.
- **F-5, the record group**: `revision`, `agents`, `commands`, `digest`, `installedAt`; advanced only for a complete set from a clean accepted source; written in place by an agreement run that repairs or adopts.
- **F-6, the status report**: the five conditions, the declared evaluation order, both revisions, the differing/blocked names, and one remedy line naming the one command.
- **F-7, agreement repair, adoption, and the dry-run plan** (zero directories, zero files, zero record writes).
- **F-8, both revisions reported** in text and `--json`, with distinguishable remedies for `unavailable`, `revision-mismatch`, and `source-dirty`.
- **F-9, the shell installer's branch**: one declared default `main-tools` for the clone **and** the raw URL, branch and commit reported on every global run, `main` selectable, help statements.
- **F-10, the shell installer's ownership**: delegation by a length-independent token-prefix comparison against the full `HEAD` commit, the seed only when no managed install is detected, the unresolvable-probe arm, the foreign-content arm, and no deletion.
- **F-11, failure consequence**: a definitions condition is reported data, never a new identity or an exit-code change; a refused artifact install performs no definitions write.
- **Delivery guards and delivery conventions**: one `minor` changeset for the five fixed packages before the first gate; the help/guide and record/status surfaces; the phase-7 phrase table; the whole battery once at the quality gate under `TMPDIR=$PWD/tmp/tmpdir`.

### 1.2 Out of Scope & Known Gaps

- **Definitions transported inside the artifact** (embedded assets, a build-time sidecar) or downloaded from the network: out of scope (NG-3, TDR-0084 DC-6). No case claims it, and `TC-GH415-SRC-002` asserts the binary installs while the definitions are `unavailable`.
- **A `--no-definitions` opt-out** (deferred, spec §7.3): no flag exists, so no case exercises one; `TC-GH415-CON-001` asserts no flag was added.
- **The `XDG_CONFIG_HOME` rung** (deferred, DEC-13): `TC-GH415-DEST-006` asserts **no** surface reads it, rather than testing a rung.
- **Removing a destination entry, including a stale product name** (NG-4, NG-8): `TC-GH415-DEF-012` asserts retention; removal is the shell uninstaller's act (`TC-GH415-LIFE-004`).
- **Rollback restoring definitions from a slot** (deferred, OQ-3): `TC-GH415-LIFE-002` asserts definitions are untouched and status reads `stale`; no restoration is claimed.
- **The definitions joining the uninstall removal matrix** (OQ-2 deferred): `TC-GH415-LIFE-003` asserts the opposite of the delivered split.
- **The generated Claude Code plugin and its content** (NG-7): `TC-GH415-DEST-004`/`TC-GH415-SHELL-010` assert the lifecycle never writes the Claude directory; no case regenerates or validates the plugin.
- **A live harness loading the installed definitions.** No case invokes `opencode`; the harness's loader behaviour is the external contract (spec §8.4, A-1), proven by the file layout and by `TC-GH415-DEST-001`/`TC-GH415-DEST-005`, not by running the harness.
- **Goal-level adoption metrics** (spec §4.1): the plan asserts the mechanism (zero bytes, zero deletions, 5/5 conditions), not a fleet measurement.
- **Historical decision records and old change folders** (NG-9): not edited, not tested.

### 1.3 Definition of Done (consolidated)

The change is done when each of the following is judged from evidence, not assertion:

1. **All 22 ACs proven by their mapped cases** (§3.1), and every NFR threshold in §3.3 has a named case.
2. **The closed vocabularies hold exactly**: dispositions `installed`, `unchanged`, `adopted`, `unavailable`, `revision-mismatch`, `source-dirty`, `blocked`, `failed`; conditions `current`, `stale`, `modified`, `unknown`, `absent` (`TC-GH415-CON-007`, `TC-GH415-STA-001..005`).
3. **The preservation guarantee is proven by name and by byte** (`TC-GH415-DEST-001..003`), not by reading the copy loop.
4. **The one-command contract is proven end to end by the real artifact once** (`TC-GH415-LIFE-005`) and by the injectable seam on every other arm.
5. **Gates green with recorded evidence**: `pnpm check` exit 0, one `minor` changeset for the five fixed packages added before the first gate run, the commit-range gate `PASS` or `SKIP` with its reason recorded, all under `TMPDIR=$PWD/tmp/tmpdir` (`TC-GH415-GATE-001..003`).
6. **Phase-7 pages reconciled** with no stale phrase and every required phrase present (`TC-GH415-DOC-002`); the delivery-owned pages (`README.md`, `AGENTS.md`, the M4 reference page, the install model) landed by delivery, not phase 7 (`TC-GH415-DOC-001`, `TC-GH415-DOC-003`).
7. **No new family, subcommand, flag, identity, or exit-code change** (`TC-GH415-CON-001`, `TC-GH415-CON-007`).
8. **Every plan phase complete with per-phase `notes:` evidence**; no AC met only by a TODO row (there are none).

## 2. References

- **Change specification**: `./chg-GH-415-spec.md` (v1.6) — §4 goals and metrics, §5 F-1..F-11 and §5.1.1..§5.1.10, §6 flows, §7 scope boundaries, §8.3 DM-1..DM-7 and §8.5 backward compatibility, §9 NFR-1..NFR-11, §10 observability, §11 RSK-1..RSK-14, §16.1/§16.1.1 file and phrase inventory, §17 AC-1..AC-22, §19 migration/seeding, §22 maintenance, Appendix C contract summary, Appendix D fixtures, Appendix E decision linkage.
- **PM notes**: `./chg-GH-415-pm-notes.yaml` — intake evidence, the #418 prerequisite, the spec acceptance, the TDR-0084 record, and the delivery notes (changeset before the first gate run; only affected tests while working and the whole battery once; gate evidence `TMPDIR=$PWD/tmp/tmpdir`; PR targets `main-tools`).
- **Testing strategy**: `.ai/rules/testing-strategy.md` — layers, module→suite mapping, invariant-test authoring (tree invariants, not branch diffs), fixture conventions, aggregate gate, evidence recording.
- **TypeScript rules**: `.ai/rules/typescript.md` — strict patterns, ports and adapters, the error contract, `bun:test` authoring.
- **Bash rules**: `.ai/rules/bash.md` — the shell installer's suite conventions.
- **Decision log**: `./chg-GH-415-spec.md` §15 DEC-1..DEC-13; TDR-0084 (`Proposed`) for the ownership move, the verified and clean source, the two-rung destination, the record and status groups, the seed rule, and the build boundary; TDR-0044 C-6 (what is at the path), TDR-0045 C-1 (the artifact runs with no checkout), TDR-0048 C-8 (amended for the definitions only).
- **Delivered surfaces under test**: `packages/cli/src/commands/install.ts`, `packages/cli/src/output/install-text.ts`, `packages/cli/src/production.ts`, `packages/cli/src/help.ts`, `packages/core/src/contracts/install.ts`, `packages/core/src/domain/install-record.ts`, `packages/core/src/domain/install-status.ts`, `packages/core/src/domain/install-admission.ts`, `packages/adapters/src/file/install-record.ts`, `packages/adapters/src/file/install-destination.ts`, `scripts/install.sh`, `scripts/uninstall.sh`.
- **Existing suites this plan extends**: `tests/behaviour/{install-record,install-replace,install-crash-matrix,install-compatibility,install-family-surface,install-admission}.test.ts`; `tests/checks/{install-lifecycle-dryrun,install-lifecycle-e2e,install-lifecycle-removal,install-lifecycle-docs,install-launcher-installer,install-error-domain}.test.ts`; `tests/structure/{install-ownership-split,install-launcher,install-conformance,install-composition-absence}.test.ts`; `tests/checks/{help-guide-coverage,doc-conformance}.test.ts`; `scripts/.tests/test-install.sh`, `scripts/.tests/test-uninstall.sh`.
- **Existing fixtures this plan extends**: `tests/fixtures/install/{home,checkouts,destinations,records,artifact,daemon,state-roots}.ts`.
- **Current-truth pages the change reconciles**: `doc/spec/features/feature-install-lifecycle.md`, `feature-agents-and-commands.md`, `feature-doc-distribution-marker.md`, `feature-cli-entrypoint.md`; `doc/guides/local-install.md`, `doc/guides/opencode-agents-and-commands-guide.md`, `doc/guides/onboarding-existing-project.md`; `doc/overview/glossary.md`; `doc/planning/oss-tooling/milestones/m4/commands/install.md` and `.../install-model.md`; `README.md`, `AGENTS.md`.
- **Canonical test-case prior art**: `doc/changes/2026-12/2026-12-02--GH-418--harness-current-file-format/chg-GH-418-test-plan.md` (delivered-tree invariants, negative register, layer table) and `doc/changes/2026-11/2026-11-27--GH-416--lane-pushes-own-evidence-commit/chg-GH-416-test-plan.md` (fixture-first AC mapping, declared coverage boundaries).

## 3. Coverage Overview

Every AC maps to at least one named case and every case traces to at least one AC, F-, NFR-, DM-, or RSK- item. Every case ID carries one change-scoped prefix, `TC-GH415-<FAMILY>-NNN`, so the family and the change are both visible and a future collision with a delivered suite is impossible. The scheme is proven unique against the delivered corpus: `grep -rn 'TC-GH415-' tests/ scripts/.tests/ tests/conformance/` returned **0 matches** (exit 1) on 2026-12-03. The delivered `TC-INST-*` (GH-346 install lifecycle), `TC-BIN-*` (launcher/installer), `TC-SYNC-*` (changeset), and the dispatch/daemon `TC-*` series are therefore untouched.

### 3.1 Functional Coverage (F-#, AC-#)

| AC | Criterion (condensed) | TC(s) | Status |
|---|---|---|---|
| AC-1 | A built artifact at commit X installing into an empty destination writes the 25 agent and 20 command files, records revision X and the 45 names, and reports both revisions separately | TC-GH415-DEF-001, TC-GH415-DEF-002, TC-GH415-DEF-008, TC-GH415-LIFE-005, TC-GH415-CON-006 | Covered |
| AC-2 | An older seeded set plus a record group at that older revision reports `stale` with both revisions, exit `0`, and the repair command; the repair run writes X's set and the next status reads `current` | TC-GH415-DEF-003, TC-GH415-DEF-005, TC-GH415-DEF-006, TC-GH415-STA-002, TC-GH415-LIFE-006 | Covered |
| AC-3 | The identical second install changes zero destination bytes, performs zero record writes, and reports the definitions disposition `unchanged` | TC-GH415-DEF-009 | Covered |
| AC-4 | Non-product files in `agents/` and `commands/` are byte-identical before and after; nothing outside the 45 names is opened, renamed, or removed | TC-GH415-DEF-008, TC-GH415-DEF-011, TC-GH415-DEF-012, TC-GH415-DEST-001, TC-GH415-DEST-002, TC-GH415-SHELL-011 | Covered |
| AC-5 | A symlink or directory at a product name is not followed or replaced, is reported `blocked` by name, the rest continue, and the group is not advanced | TC-GH415-DEF-010, TC-GH415-DEST-003 | Covered |
| AC-6 | `scripts/install.sh --help` and the install guides (`doc/guides/local-install.md`, `doc/guides/onboarding-existing-project.md`) state the default branch `main-tools` and how to select another (`--branch`/`ADOS_BRANCH`, with `main` as the public baseline), the copy-by-name/no-delete rule, and the destination root | TC-GH415-SHELL-001, TC-GH415-DOC-001, TC-GH415-DOC-002 | Covered |
| AC-7 | A global run with no branch argument clones/updates `main-tools` and prints branch and commit; `--branch main` selects and prints `main` | TC-GH415-SHELL-002, TC-GH415-SHELL-003 | Covered |
| AC-8 | Every documented one-liner — in `README.md` and in `doc/guides/onboarding-existing-project.md` — fetches the script from the same declared default branch the clone uses (`main-tools`, with `--branch main` selecting the public baseline) | TC-GH415-SHELL-004, TC-GH415-DOC-001, TC-GH415-DOC-002 | Covered |
| AC-9 | `current`, `stale`, `modified`, `unknown`, and `absent` are each reported with the declared destination and, for every non-`current` class, the repair command; no write, no network/build/harness/daemon call | TC-GH415-DEF-011, TC-GH415-STA-001, TC-GH415-STA-002, TC-GH415-STA-003, TC-GH415-STA-004, TC-GH415-STA-005, TC-GH415-STA-006 | Covered |
| AC-10 | A destination identical to the running set with no record group is adopted: no destination write, the set recorded in place, disposition `adopted`, next status `current` | TC-GH415-DEF-004, TC-GH415-LIFE-006 | Covered |
| AC-11 | A checkout at another commit writes no definition file, reports `revision-mismatch` with both revisions, leaves the group unchanged, and keeps the delivered exit code | TC-GH415-SRC-001, TC-GH415-CON-007 | Covered |
| AC-12 | A compiled artifact in a directory that resolves to no stable checkout, **or** whose commit or path-scoped status read cannot be performed, still installs the binary at the delivered outcome and exit code; the definitions disposition is `unavailable` with its reported cause (`no-source` or `git-unreadable`), carried in the install outcome and its text; the record keeps its previous claim (byte-identical); `install status` reports the destination's true condition (one of the five) with the remedy | TC-GH415-DEF-014, TC-GH415-SRC-002, TC-GH415-SRC-006, TC-GH415-CON-007 | Covered |
| AC-13 | `install --dry-run` creates no directory, writes no file, touches no record, and the plan names the destination, source revision, file count, and would-be disposition | TC-GH415-LIFE-001 | Covered |
| AC-14 | The Claude Code directory is byte-identical after any lifecycle install; only `--tool claude`/`--tool all` writes it | TC-GH415-DEST-004, TC-GH415-SHELL-010 | Covered |
| AC-15 | Prompt-required families are 34, install rows are 10, no identity/flag/subcommand was added, and both `--json` payloads carry the new data additively | TC-GH415-DEF-002, TC-GH415-CON-001, TC-GH415-CON-002, TC-GH415-DOC-003 | Covered |
| AC-16 | An older record without the group and a newer record with it both read as a record, the absent group reports `unknown`, and the payload is deterministic across two runs | TC-GH415-CON-002, TC-GH415-CON-003, TC-GH415-CON-004 | Covered |
| AC-17 | After an install, rollback leaves definitions untouched, preserves the group, and status reports `stale` with both revisions and the repair command | TC-GH415-DEF-013, TC-GH415-LIFE-002 | Covered |
| AC-18 | `install uninstall` removes no definition file and the residual set is unchanged; the shell uninstaller still removes the 45 by name with its suite green; a later install re-creates the set (removal is not durable) | TC-GH415-DEF-013, TC-GH415-LIFE-003, TC-GH415-LIFE-004 | Covered |
| AC-19 | The shell global mode delegates only to an artifact whose 7-character token commit part is a prefix of the full `HEAD` commit (length-independent, `-dirty` accepted); otherwise it installs no artifact and seeds only when no managed install is detected; managed content withholds the seed; an unresolvable probe seeds and reports "could not determine"; foreign content withholds the seed and is byte-untouched | TC-GH415-SHELL-005, TC-GH415-SHELL-006, TC-GH415-SHELL-007, TC-GH415-SHELL-008, TC-GH415-SHELL-009, TC-GH415-SHELL-010, TC-GH415-SHELL-011 | Covered |
| AC-20 | One `minor` changeset for the five fixed packages precedes the first gate run, `pnpm check` is green, and every phase-7 page has no stale phrase and its required phrases | TC-GH415-DOC-002, TC-GH415-DOC-004, TC-GH415-GATE-001, TC-GH415-GATE-002, TC-GH415-GATE-003 | Covered |
| AC-21 | With `OPENCODE_GLOBAL_DIR` unset, the lifecycle, the shell seed, and the shell uninstaller all resolve `<home>/.config/opencode` with `agents/`/`commands/`; with it set, all three resolve it; no surface reads `XDG_CONFIG_HOME` | TC-GH415-DEST-005, TC-GH415-DEST-006 | Covered |
| AC-22 | A checkout at X with one modified tracked and one untracked definition writes zero definition files, reports `source-dirty` naming both paths, leaves the group unchanged, still installs the binary at the delivered outcome and exit code, and status reports the destination's true condition; every other non-empty path-scoped status form (staged addition or rename, deletion, untracked, ignored) is the same outcome; **reverting** the edits so the source is clean at X lets the same artifact's `install` install X's set and advance the group; **committing** them as Y makes the same artifact report `revision-mismatch` naming X and Y, and a rebuilt artifact at Y installs Y's set and advances the group | TC-GH415-SRC-003, TC-GH415-SRC-004, TC-GH415-SRC-005, TC-GH415-CON-006, TC-GH415-CON-007 | Covered |

**Coverage: 22 of 22 ACs (100%) across 64 cases.** No AC is TODO.

Functional-capability roll-up:

| F-# | Capability | TC(s) |
|---|---|---|
| F-1 | One command installs both artifact classes | TC-GH415-DEF-001, TC-GH415-LIFE-005, TC-GH415-LIFE-006 |
| F-2 | Source resolution, revision verification, cleanliness | TC-GH415-DEF-001, TC-GH415-DEF-014, TC-GH415-SRC-001, TC-GH415-SRC-002, TC-GH415-SRC-003, TC-GH415-SRC-004, TC-GH415-SRC-005, TC-GH415-SRC-006, TC-GH415-LIFE-005 |
| F-3 | Declared harness destination derivation | TC-GH415-DEST-004, TC-GH415-DEST-005, TC-GH415-DEST-006, TC-GH415-DEST-007 |
| F-4 | Copy by name, differences only, delete nothing | TC-GH415-DEF-008, TC-GH415-DEF-009, TC-GH415-DEF-011, TC-GH415-DEF-012, TC-GH415-DEST-001, TC-GH415-DEST-002, TC-GH415-DEST-003 |
| F-5 | Record group in the existing record | TC-GH415-DEF-001, TC-GH415-DEF-003, TC-GH415-DEF-004, TC-GH415-DEF-008, TC-GH415-SRC-003, TC-GH415-SRC-005, TC-GH415-LIFE-005, TC-GH415-CON-006 |
| F-6 | Status report and named remedy | TC-GH415-DEF-003, TC-GH415-STA-001, TC-GH415-STA-002, TC-GH415-STA-003, TC-GH415-STA-004, TC-GH415-STA-005, TC-GH415-STA-006, TC-GH415-LIFE-002 |
| F-7 | Agreement repair, adoption, dry-run plan | TC-GH415-DEF-003, TC-GH415-DEF-004, TC-GH415-DEF-005, TC-GH415-DEF-006, TC-GH415-LIFE-001 |
| F-8 | Both revisions reported | TC-GH415-DEF-001, TC-GH415-DEF-002 |
| F-9 | Shell installer follows and reports the branch | TC-GH415-SHELL-001, TC-GH415-SHELL-002, TC-GH415-SHELL-003, TC-GH415-SHELL-004, TC-GH415-DOC-001, TC-GH415-DOC-003 |
| F-10 | Shell delegation, seed, and ownership arms | TC-GH415-DEST-004, TC-GH415-SHELL-005, TC-GH415-SHELL-006, TC-GH415-SHELL-007, TC-GH415-SHELL-008, TC-GH415-SHELL-009, TC-GH415-SHELL-010, TC-GH415-SHELL-011 |
| F-11 | A definitions condition never refuses a completed artifact install | TC-GH415-DEF-007, TC-GH415-DEF-010, TC-GH415-SRC-001, TC-GH415-SRC-002, TC-GH415-SRC-003, TC-GH415-CON-007 |

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

`API-#` and `EVT-#` are **N/A**: the spec adds no HTTP surface and no event or message (spec §8.1, §8.2).

| Element | Contract under test | TC(s) |
|---|---|---|
| DM-1 Installed definitions set | The product's `*.md` names under `agents/` and `commands/` with their content; 25 + 20 at this commit; names derived from the source, never hardcoded | TC-GH415-DEF-001, TC-GH415-DEF-008, TC-GH415-DEST-001 |
| DM-2 Definitions source | A stable checkout whose current commit equals the running commit and whose path-scoped status over both source directories is empty, ignored files included; artifact directory first, recorded `sourceCheckout` second | TC-GH415-SRC-001..006 |
| DM-3 Definitions record group | Optional additive `install.record.v1` group: `revision`, `agents`, `commands`, `digest`, `installedAt`; written only for a clean accepted source and a complete set | TC-GH415-DEF-001, TC-GH415-DEF-008, TC-GH415-CON-003, TC-GH415-CON-006 |
| DM-4 Definitions status group | Additive `install.status.v1` group: condition, recorded and running revisions, destination root and subdirectories, counts, differing/blocked names, remedy | TC-GH415-STA-001..006, TC-GH415-CON-002 |
| DM-5 Definitions outcome | Additive `install` outcome member: disposition, source revision, destination, counts, blocked names, offending paths, failure reason | TC-GH415-DEF-002, TC-GH415-CON-002 |
| DM-6 Closed vocabularies | Dispositions and status conditions exactly as declared; no extra token; no `-dirty` confusion | TC-GH415-CON-007, TC-GH415-STA-001..005, TC-GH415-DEF-014 |
| DM-7 Install git reads | The checkout's current commit and a path-scoped status read over both source directories, ignored files included, on the delivered port; at most once each per run (exactly once when a candidate resolves, zero when none does); local only | TC-GH415-SRC-006, TC-GH415-CON-005 |
| Harness directory convention (external) | The OpenCode harness loads `agents/` and `commands/` under the config root the shell installer already uses | TC-GH415-DEST-005, TC-GH415-DEST-006 |

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Threshold | How it is verified | TC(s) |
|---|---|---|---|
| NFR-1 | Second install: 0 bytes, 0 record writes, `unchanged` | Byte compare of the destination tree and the record file; disposition assertion | TC-GH415-DEF-009 |
| NFR-2 | 0 non-product entries opened/renamed/unlinked/removed; sentinel byte-identical | Instrumented file port operation log plus byte hashes of both sentinels; shell seed arm | TC-GH415-DEST-001, TC-GH415-DEST-002, TC-GH415-SHELL-011 |
| NFR-3 | ≤ 1 s for 45 files; one `list` per source directory, one `digest` per compared file, the two git reads at most once each per run (exactly once when a candidate resolves, zero when none does); no network/build/harness | Call-count spy over the file and git ports; timed run recorded; import scan | TC-GH415-SRC-006, TC-GH415-CON-005, TC-GH415-LIFE-001 |
| NFR-4 | Status ≤ 2 s, zero writes, no network/build/harness/daemon call, reads record plus recorded destination entries | Full tree snapshot (paths, size, `mtimeNs`, mode), port/daemon call log, timed run | TC-GH415-STA-006 |
| NFR-5 | Every file staged and renamed; no partial file; a failed write leaves previous bytes | Injected failing `copyStaged`/`writeStaged` at the Nth file; byte compare of every destination entry | TC-GH415-DEF-010 |
| NFR-6 | Newer reader accepts older records and vice versa; only declared fields reconstructed; deterministic | Record fixture pair parsed and re-serialized; two-run byte equality | TC-GH415-CON-002, TC-GH415-CON-003 |
| NFR-7 | Shell help and lifecycle help state the declared facts; help-coverage gate green | Captured `--help`; static inventory assertion; gate run | TC-GH415-SHELL-001, TC-GH415-DOC-001, TC-GH415-DOC-003 |
| NFR-8 | Every write under home, config root, or destination; Claude directory never written; an explicit outside-home override is named | Operation-log path prefix assertions; Claude tree snapshot; output/status naming assertion | TC-GH415-DEST-004, TC-GH415-DEST-007 |
| NFR-9 | 34 families, 10 install identities, declared identity table and allowlist counts unchanged, no new flag/subcommand | Static inventory and identity-table assertions | TC-GH415-CON-001 |
| NFR-10 | 100% of recorded sets from a clean accepted source; 0 sets recorded from an unverified or dirty source; a refused or failed artifact install performs no definitions write | Disposition table over the record-advance rule; dirty/mismatch/absent arms; refused-install arms | TC-GH415-CON-006, TC-GH415-SRC-001, TC-GH415-SRC-003, TC-GH415-SRC-004, TC-GH415-SRC-005, TC-GH415-DEF-007 |
| NFR-11 | Same state produces byte-identical status and outcome groups; status invents no timestamp | Two-run byte equality of both payloads and their text renders | TC-GH415-CON-004 |

### 3.4 Ticket Traceability (required behaviours 1..5 and the ticket's four ACs)

Spec Appendix A maps the ticket to the ACs; this table maps them to cases.

| Ticket item | Spec criterion | TC(s) |
|---|---|---|
| **Required 1**: one command installs the product and its definitions from one build, reporting the revision of each | AC-1, AC-3, AC-10, AC-13 | **TC-GH415-DEF-001** (the one-command install), **TC-GH415-DEF-009** (the second run), **TC-GH415-DEF-004** (adoption), **TC-GH415-LIFE-001** (dry-run), TC-GH415-LIFE-005, TC-GH415-LIFE-006 |
| **Required 2**: the global install follows `main-tools` and reports the branch; the public baseline stays selectable | AC-6, AC-7, AC-8 | **TC-GH415-SHELL-002**, **TC-GH415-SHELL-003**, TC-GH415-SHELL-001, TC-GH415-SHELL-004, TC-GH415-DOC-001, TC-GH415-DOC-002 |
| **Required 3**: a file the product does not ship is never removed or changed, and the help says so | AC-4, AC-5, AC-6 | **TC-GH415-DEST-001**, **TC-GH415-DEST-002**, TC-GH415-DEST-003, TC-GH415-SHELL-001, TC-GH415-DOC-001 |
| **Required 4**: `install status` reports whether the definitions match the installed build and names the updating command | AC-2, AC-9, AC-10, AC-17 | **TC-GH415-STA-002**, **TC-GH415-STA-001..006**, TC-GH415-DEF-003, TC-GH415-LIFE-002 |
| **Required 5**: another harness's directories are written only on request | AC-14, AC-19 | **TC-GH415-DEST-004**, **TC-GH415-SHELL-010**, TC-GH415-SHELL-001 |
| **Ticket AC**: a mismatch is reported by revision and repaired by the documented command (fixture) | AC-2 | **TC-GH415-STA-002** + **TC-GH415-DEF-003** (the fixture's two halves) |
| **Ticket AC**: running the install twice changes nothing the second time | AC-3 | **TC-GH415-DEF-009** |
| **Ticket AC**: a global agent file the product does not ship is byte-identical | AC-4 | **TC-GH415-DEST-001** |
| **Ticket AC**: the help states the default branch and how to select another | AC-6 | **TC-GH415-SHELL-001** and **TC-GH415-DOC-001** |

### 3.5 Risk-to-Test Mapping (RSK-1..RSK-14)

| Risk | What could go wrong | Proving case(s) |
|---|---|---|
| RSK-1 | The binary runs outside any checkout, so no source resolves | TC-GH415-SRC-002 (the `unavailable` arm, bootstrap remedy), TC-GH415-SRC-006 (recorded-source fallback) |
| RSK-2 | The checkout moved past the build, so definitions would come from another revision | TC-GH415-SRC-001 (mismatch, nothing written, both revisions named) |
| RSK-3 | A definitions write fails part-way and a session loads a mixed set | TC-GH415-DEF-010 (staged rename, previous bytes, group not advanced), TC-GH415-STA-003 (`modified` reported) |
| RSK-4 | A same-named entry is a symlink or directory | TC-GH415-DEST-003 (not followed, not replaced, `blocked` by name) |
| RSK-5 | An adopter's hand-edited product file is overwritten | TC-GH415-DEF-011 (the overwrite is intended), TC-GH415-STA-003 (`modified` before the next install), TC-GH415-DEST-001 (non-product edits safe) |
| RSK-6 | Three surfaces diverge on an XDG host | TC-GH415-DEST-005, TC-GH415-DEST-006 (one root, no XDG read) |
| RSK-7 | The new default, delegation, or the unresolvable arm changes the bootstrap | TC-GH415-SHELL-002, TC-GH415-SHELL-003, TC-GH415-SHELL-006, TC-GH415-SHELL-008 |
| RSK-8 | The shell delegates to a stale artifact and installs an older binary | TC-GH415-SHELL-005 (prefix test; mismatch installs nothing and names the rebuild) |
| RSK-9 | The seed and the lifecycle disagree between a seed and the next install | TC-GH415-SHELL-006 (seed), TC-GH415-SHELL-007 (withheld behind a managed install), TC-GH415-DEF-004 (adoption), TC-GH415-STA-004 (`unknown` in the window) |
| RSK-10 | The additive record/payload change breaks pinned shapes or older binaries | TC-GH415-CON-003 (both directions), TC-GH415-CON-002 (additive members), TC-GH415-GATE-002 (pinned suites green) |
| RSK-11 | The CLI registry collides with #435 | TC-GH415-CON-001 (counts unchanged), TC-GH415-GATE-002 (merge keeps both; battery green) |
| RSK-12 | Status is wrong because an edit leaves the digest matching | TC-GH415-DEF-008 (digest covers names and content; an added/removed name changes it), TC-GH415-STA-005 (emptied destination is `absent`) |
| RSK-13 | A checkout carrying uncommitted definition edits cannot install its definitions | TC-GH415-SRC-003, TC-GH415-SRC-004, TC-GH415-SRC-005 (declared, reported with paths; repaired by revert at X, or by commit plus a rebuild at Y) |
| RSK-14 | An operator expects the shell uninstaller's removal to be durable | TC-GH415-LIFE-004 (the next install re-creates the set; `install uninstall` runs first) |

### 3.6 Delivery-Order Dependencies

Each ordering below is load-bearing and is proved by a named case, not assumed.

| Ordering | Why it is load-bearing | Proving case |
|---|---|---|
| Source verified **before** any copy | A copy that precedes verification installs a working tree's edits as the build's definitions | TC-GH415-SRC-001, TC-GH415-SRC-003 (zero writes asserted after the decision) |
| Destination final **before** the definitions step | A refused or failed artifact install must perform no definitions write | TC-GH415-DEF-007 |
| Definitions step **before** the record write | The record written last must describe both what is at the destination and what is installed as definitions | TC-GH415-DEF-001 (the record names the set the destination holds) |
| Record group advanced **only** on a complete set | A partial or blocked set recorded as success makes status lie | TC-GH415-DEF-010, TC-GH415-DEST-003, TC-GH415-CON-006 |
| Changeset added **before** the first gate run | The pre-check refuses a battery run with no changeset (exit 1, no test spawned) | TC-GH415-GATE-001 |
| Phase-7 docs **after** the field names settle | The pages quote the exact phrases and the record/status group names | TC-GH415-DOC-002, TC-GH415-DOC-004 |
| Whole battery **once** at the quality gate | Only affected suites while iterating; one aggregate run with recorded evidence | TC-GH415-GATE-002 |

## 4. Test Types and Layers

| Layer | Framework / runner | Root | Used for |
|---|---|---|---|
| Unit / contract | `bun:test` | `tests/behaviour/**`, `tests/structure/**`, exported pure functions | Record build/parse/serialize, digest, condition computation, closed vocabularies |
| Behaviour (in-process) | `bun:test` over the composed handler with injected ports | `tests/behaviour/install-*.test.ts` | The definitions step, source resolution, copy rule, agreement repair, status conditions |
| Integration (checks) | `bun:test` over the real command/script, scratch roots | `tests/checks/install-*.test.ts` | Dry-run zero-write, one-command end to end, uninstall boundary, docs/help |
| Structure | `bun:test` over source text and inventories | `tests/structure/install-*.test.ts` | Composition absence, ownership split, grammar/inventory, launcher delegation and seed declarations |
| Bash | Embedded `run_test` harness | `scripts/.tests/test-*.sh` | `scripts/install.sh` branch, delegation, seed, probe, help; `scripts/uninstall.sh` by-name removal |
| Real-artifact E2E | Compiled binary, once | `tests/checks/install-lifecycle-e2e.test.ts` | The actual process edge installing both artifact classes |
| Inspection | Shell `grep`/`git diff`/`git show` | Repository tree and change folder | Phase-7 phrase table, release-note content, registry merge resolution |

Type mapping used in §5.2: `Unit` and `Contract` for structure/unit suites, `Integration` for checks and wiring, `E2E` for the compiled-artifact and scratch-home runs, `Manual` for inspection-only cases, `Performance` for the recorded time bounds.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Scenario type | Layer | Priority | AC |
|---|---|---|---|---|---|
| TC-GH415-DEF-001 | One command installs the 45 definitions and records revision X | Happy Path | behaviour | Critical | AC-1 |
| TC-GH415-DEF-002 | The machine outcome and status payload carry the definitions additively | Happy Path | behaviour | High | AC-1, AC-15 |
| TC-GH415-DEF-003 | An older recorded set is repaired by the one command and reads current | Happy Path | behaviour | Critical | AC-2 |
| TC-GH415-DEF-004 | A seeded destination with no record group is adopted without a destination write | Corner Case | behaviour | Critical | AC-10 |
| TC-GH415-DEF-005 | The agreement run repairs differing definitions and reconciles the record in place | Corner Case | behaviour | Critical | AC-2 |
| TC-GH415-DEF-006 | An agreement run over a current recorded set writes nothing at all | Corner Case | behaviour | High | AC-2 |
| TC-GH415-DEF-007 | A refused artifact install performs no definitions write | Negative | behaviour | Critical | NFR-10 (DoD union; reverse direction of F-11) |
| TC-GH415-DEF-008 | Installed definitions equal the source and the rollup digest is recomputable | Happy Path | behaviour | Critical | AC-1, AC-4 |
| TC-GH415-DEF-009 | The identical second install writes zero bytes and zero records | Happy Path | behaviour | Critical | AC-3 |
| TC-GH415-DEF-010 | A failed definitions write leaves previous bytes and advances no group | Negative | behaviour | Critical | AC-5, NFR-5 |
| TC-GH415-DEF-011 | A hand-edited product file is overwritten; a non-product edit is reported first | Corner Case | behaviour | High | AC-4, AC-9 |
| TC-GH415-DEF-012 | A stale product name is retained, never pruned | Edge Case | behaviour | High | AC-4 |
| TC-GH415-DEF-013 | Only `install` touches definitions; rollback, uninstall, purge, migrate do not | Negative | behaviour | Critical | AC-17, AC-18 |
| TC-GH415-DEF-014 | A source with no `*.md` is unavailable, never a vacuous success | Negative | behaviour | High | AC-12 |
| TC-GH415-SRC-001 | A checkout at another commit reports revision-mismatch and writes nothing | Negative | behaviour | Critical | AC-11 |
| TC-GH415-SRC-002 | No resolvable checkout or an unperformable read reports unavailable and the binary still installs | Negative | behaviour | Critical | AC-12 |
| TC-GH415-SRC-003 | A dirty definition source reports source-dirty naming both paths | Negative | behaviour | Critical | AC-22 |
| TC-GH415-SRC-004 | Every non-empty path-scoped status form is source-dirty | Negative | behaviour | Critical | AC-22 |
| TC-GH415-SRC-005 | A reverted source installs X; a committed source needs a rebuilt artifact | Happy Path | behaviour | Critical | AC-22 |
| TC-GH415-SRC-006 | The recorded source fallback and the two local git reads | Corner Case | behaviour | High | AC-12, NFR-3 |
| TC-GH415-STA-001 | `current`: the recorded set matches the running build and the destination | Happy Path | behaviour | Critical | AC-9 |
| TC-GH415-STA-002 | `stale`: both revisions and the repair command, exit 0 | Happy Path | behaviour | Critical | AC-2, AC-9 |
| TC-GH415-STA-003 | `modified`: the destination differs from its record at the same revision | Negative | behaviour | Critical | AC-9 |
| TC-GH415-STA-004 | `unknown`: no readable group, unattributed and remedied | Negative | behaviour | High | AC-9 |
| TC-GH415-STA-005 | `absent` and the declared evaluation order | Negative | behaviour | Critical | AC-9 |
| TC-GH415-STA-006 | Status is read-only, bounded, and silent on network, build, harness, daemon | Regression | behaviour | Critical | AC-9 |
| TC-GH415-DEST-001 | Non-product entries are byte-identical in both subdirectories | Happy Path | behaviour | Critical | AC-4 |
| TC-GH415-DEST-002 | No entry outside the 45 names is opened, renamed, or removed | Regression | behaviour | Critical | AC-4 |
| TC-GH415-DEST-003 | A symlink or directory at a product name is blocked by name | Edge Case | behaviour | Critical | AC-5 |
| TC-GH415-DEST-004 | The Claude Code directory is byte-identical and never written by the lifecycle | Regression | behaviour | Critical | AC-14 |
| TC-GH415-DEST-005 | With the override unset, all three surfaces resolve the home default | Happy Path | behaviour | Critical | AC-21 |
| TC-GH415-DEST-006 | With the override set, all three surfaces resolve it and none reads XDG | Corner Case | behaviour | Critical | AC-21 |
| TC-GH415-DEST-007 | Every write lands under home, config root, or destination | Regression | behaviour | High | NFR-8 |
| TC-GH415-SHELL-001 | The global install's help states the default, selector, destination, and copy rule | Happy Path | bash | Critical | AC-6 |
| TC-GH415-SHELL-002 | The default global run clones/updates main-tools and reports branch and commit | Happy Path | bash | Critical | AC-7 |
| TC-GH415-SHELL-003 | `--branch main` selects the public baseline and is reported | Happy Path | bash | High | AC-7 |
| TC-GH415-SHELL-004 | The raw URL and the clone share one declared default branch | Regression | bash | High | AC-8 |
| TC-GH415-SHELL-005 | Delegation compares the 7-character token prefix with full HEAD, not `--short` | Corner Case | bash | Critical | AC-19 |
| TC-GH415-SHELL-006 | No equal artifact and no managed install seeds the bootstrap set | Happy Path | bash | Critical | AC-19 |
| TC-GH415-SHELL-007 | A managed install withholds the seed and names `install` | Negative | bash | Critical | AC-19 |
| TC-GH415-SHELL-008 | An unresolvable install-path probe seeds and reports "could not determine" | Negative | bash | Critical | AC-19 |
| TC-GH415-SHELL-009 | Foreign content at the brand install path withholds the seed and is untouched | Negative | bash | Critical | AC-19 |
| TC-GH415-SHELL-010 | Only the selected harness's directory is written | Regression | bash | Critical | AC-14, AC-19 |
| TC-GH415-SHELL-011 | The seed copies by name, deletes nothing, and reports branch and commit | Happy Path | bash | High | AC-4, AC-19 |
| TC-GH415-LIFE-001 | The definitions dry-run plans without writing | Happy Path | checks | Critical | AC-13 |
| TC-GH415-LIFE-002 | Rollback leaves definitions untouched, preserves the group, and status reads stale | Corner Case | behaviour | Critical | AC-17 |
| TC-GH415-LIFE-003 | `install uninstall` removes no definition file | Regression | checks | Critical | AC-18 |
| TC-GH415-LIFE-004 | The shell uninstaller's by-name removal is not durable on a managed host | Corner Case | bash + checks | Critical | AC-18 |
| TC-GH415-LIFE-005 | The real artifact installs both artifact classes in one run | Happy Path | E2E | Critical | AC-1 |
| TC-GH415-LIFE-006 | A pre-change host gains recorded definitions on its next install | Regression | behaviour | Critical | AC-2, AC-10 |
| TC-GH415-CON-001 | The command surface stays 34 families and 10 install identities | Regression | structure | Critical | AC-15 |
| TC-GH415-CON-002 | Both machine payloads stay additive and deterministic | Regression | behaviour | High | AC-15, AC-16 |
| TC-GH415-CON-003 | The record reads in both directions with and without the group | Corner Case | behaviour | Critical | AC-16 |
| TC-GH415-CON-004 | Two reads of one state are byte-identical | Regression | behaviour | High | AC-16 |
| TC-GH415-CON-005 | The lifecycle holds no network or build client | Regression | structure | Critical | NFR-3, DM-7 |
| TC-GH415-CON-006 | The record group advances only for a complete clean set | Regression | behaviour | Critical | AC-1, AC-22 |
| TC-GH415-CON-007 | A definitions condition never refuses a completed artifact install | Regression | behaviour | Critical | AC-11, AC-12, AC-22 |
| TC-GH415-DOC-001 | The install guides state the one command, status, no-delete rule, and the declared one-liners | Happy Path | inspection | High | AC-6, AC-8 |
| TC-GH415-DOC-002 | Every phase-7 page loses its stale phrase and carries its required one | Manual | inspection | Critical | AC-6, AC-8, AC-20 |
| TC-GH415-DOC-003 | `install` and `install status` help state the step and the report | Happy Path | checks | High | AC-15, NFR-7 |
| TC-GH415-DOC-004 | The ownership-split statement moves to the lifecycle | Regression | structure | High | AC-20 |
| TC-GH415-GATE-001 | One minor changeset for the five fixed packages precedes the first gate | Happy Path | integration | High | AC-20 |
| TC-GH415-GATE-002 | The aggregate battery is green with recorded evidence | Happy Path | integration | Critical | AC-20 |
| TC-GH415-GATE-003 | The CI job set and the commit-range gate stay green | Happy Path | integration | High | AC-20 |

### 5.2 Scenario Details

#### TC-GH415-DEF-001 - One command installs the 45 definitions and records revision X

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-1, F-1, F-2, F-5, F-8, NFR-10, DM-1, DM-3, DM-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts` (new); fixture `tests/fixtures/install/definitions/source.ts` and `destination.ts`
**Tags**: @backend, @install, @definitions

**Preconditions**:
- A scratch checkout at commit X carrying the 25 agent and 20 command `*.md` files, whose fake git port reports commit X and an empty path-scoped status.
- An empty or absent definitions destination under a scratch `HOME`; the fake file port records every operation.

**Steps**:
1. Invoke `install` with the running identity at X.
2. Assert the destination holds exactly the source basenames under `agents/` and `commands/`, with byte-identical content.
3. Read the record and assert the definitions group names revision X, the sorted 45 names, a digest, and `installedAt`.
4. Assert the text output names the artifact revision and the definitions revision separately, with the counts `25 agents, 20 commands` and disposition `installed`.

**Expected Outcome**:
- 25 + 20 files at the destination; the record group complete and naming X; both revisions printed; disposition `installed`.
- A destination file set that differs from the source in any name or byte fails by name.

**Oracle**: The source tree listing and content hashes; the record group's names and digest recomputed from the destination.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts`; the record JSON and the captured text lines.

#### TC-GH415-DEF-002 - The machine outcome and status payload carry the definitions additively

**Scenario Type**: Happy Path
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-1, AC-15, F-8, DM-4, DM-5, NFR-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; `tests/behaviour/install-status-definitions.test.ts` (new)
**Tags**: @backend, @json, @install

**Preconditions**:
- The delivery plan fixes the literal member names; this case uses them as the plan declares.

**Steps**:
1. Run `install --json` and assert the outcome's `definitions` member carries disposition, source revision, destination, counts, blocked names, offending paths, and failure reason (null/absent where not applicable).
2. Run `install status --json` and assert the status `definitions` group carries condition, recorded and running revisions, destination root and subdirectories, counts, differing/blocked names, and remedy.
3. Assert every pre-existing key of both payloads is unchanged in name and meaning (additive only).

**Expected Outcome**:
- Both payloads gain exactly one member/group; no existing key moves or changes type; a consumer that ignores the new member reads the old payload.

**Oracle**: The delivered payload shapes at the base commit compared key-by-key; the spec's DM-4/DM-5 field lists.
**Evidence**: Captured JSON for both commands plus a key-set diff of old vs new.

#### TC-GH415-DEF-003 - An older recorded set is repaired by the one command and reads current

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-2, F-5, F-6, F-7, DM-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; fixture "older set"
**Tags**: @backend, @install, @repair

**Preconditions**:
- A destination seeded with revision W's set and a record group naming W; the running identity is X.

**Steps**:
1. Run `install` at X.
2. Assert every differing name is replaced by X's content and the record group now names X, with the digest recomputed.
3. Run `install status`; assert `current`.

**Expected Outcome**:
- The destination holds X's set; the record names X; status `current`.
- W-only names are retained (NG-8), never removed.

**Oracle**: X's source content hashes; the record group; the status condition.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts` with the before/after listing.

#### TC-GH415-DEF-004 - A seeded destination with no record group is adopted without a destination write

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-10, F-5, F-7, RSK-9, DM-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; fixture "seeded set"
**Tags**: @backend, @install, @adoption

**Preconditions**:
- The destination holds exactly X's set (a shell-seeded set); the record carries no definitions group; the artifact destination agrees with the running build so the run is an agreement run.

**Steps**:
1. Snapshot the destination (bytes, names, `mtimeNs`).
2. Run `install` at X.
3. Assert the destination snapshot is unchanged and the file port recorded zero destination writes.
4. Assert the record now carries the group and the disposition is `adopted`; run status and assert `current`.

**Expected Outcome**:
- Zero destination bytes written; the set recorded in place; `adopted`; next status `current`.
- A run that rewrites identical files, or reports `installed`, fails this case.

**Oracle**: The destination snapshot and the file port's operation log; the record group; the status condition.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts`; the snapshot diff and record JSON.

#### TC-GH415-DEF-005 - The agreement run repairs differing definitions and reconciles the record in place

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-2, F-7, DM-3, DM-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; fixture "older set" with an agreeing artifact destination
**Tags**: @backend, @install, @agreement

**Preconditions**:
- The artifact destination equals the running artifact (agreement run); the definitions destination is at revision W with a record naming W; the daemon port records calls.

**Steps**:
1. Run `install` at X and assert no staging, no destination rename, no slot swap, and no daemon action occurred.
2. Assert the differing definition files were written and the record reconciled in place.
3. Assert the outcome reports the repair and the definitions disposition.

**Expected Outcome**:
- One write class is added to the delivered agreement path (definitions), with the artifact untouched; the record reconciliation is the only record write.
- Any artifact rename, slot swap, or daemon stop in this run fails the case by operation name.

**Oracle**: The file and daemon port logs; the record's in-place reconciliation report.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts`; the operation log.

#### TC-GH415-DEF-006 - An agreement run over a current recorded set writes nothing at all

**Scenario Type**: Corner Case
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-2, F-7, NFR-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; fixture "idempotent second run"
**Tags**: @backend, @install, @dry

**Preconditions**:
- An agreeing artifact destination and a definitions destination whose group names X and whose digest matches.

**Steps**:
1. Snapshot the record file and the destination.
2. Run `install` at X.
3. Assert zero bytes written and zero record writes (the record file is byte-identical, including `mtimeNs`).

**Expected Outcome**:
- The delivered agreement sentence "nothing is written" is true exactly for this arm; the group is not rewritten.
- A run that rewrites `installedAt` on an unchanged set fails the record byte equality.

**Oracle**: Byte equality of the record and the destination snapshot.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts`; the snapshot equality assertion.

#### TC-GH415-DEF-007 - A refused artifact install performs no definitions write

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-11, NFR-10, DEC-4, RSK-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; existing `tests/behaviour/install-admission.test.ts` arms reused
**Tags**: @backend, @install, @negative

**Preconditions**:
- Four refusing arms: an admission refusal (linked worktree), an identity refusal (dev build/not owning), a daemon refusal, and a grammar refusal.

**Steps**:
1. For each arm, snapshot the definitions destination and the record.
2. Invoke `install`.
3. Assert the refusal is the delivered typed outcome and both snapshots are unchanged, with zero file-port operations inside the destination.

**Expected Outcome**:
- Zero definitions writes on every refused arm; the refusal code/exit is the delivered one (no new identity).

**Oracle**: The destination/record snapshots and the port log; the delivered error code.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts` with the four arm names.

#### TC-GH415-DEF-008 - Installed definitions equal the source and the rollup digest is recomputable

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-1, AC-4, F-4, F-5, DM-1, DM-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; pure digest helper in `packages/core/src/domain/install-record.ts`
**Tags**: @backend, @digest

**Preconditions**:
- A completed install; the source available for comparison.

**Steps**:
1. Compare every installed file's SHA-256 with its source file.
2. Recompute the rollup digest from the destination alone over the sorted `name` and per-file SHA-256 pairs; assert it equals the record's `digest`.
3. Mutate one recorded file's content; assert the recompute differs.
4. Add a name to the record's list without a destination file; assert the recompute differs (the list is part of the oracle).

**Expected Outcome**:
- Content equality per file; the rollup recomputes from the destination alone; a content change or a name-list change is detected.
- A digest computed from the source rather than the destination cannot satisfy step 2 (no source is supplied to the helper).

**Oracle**: The spec's DM-3 definition of the rollup digest.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts`; per-file hashes and the three digest arms.

#### TC-GH415-DEF-009 - The identical second install writes zero bytes and zero records

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-3, F-4, NFR-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; fixture "idempotent second run"
**Tags**: @backend, @install, @idempotence

**Preconditions**:
- TC-GH415-DEF-001 completed once into the same runtime.

**Steps**:
1. Snapshot the destination (paths, sizes, `mtimeNs`, modes) and the record bytes.
2. Run the identical `install` again.
3. Assert the destination snapshot and the record bytes are identical, the port recorded zero destination writes, and the definitions disposition is `unchanged`.

**Expected Outcome**:
- 0 bytes, 0 record writes, `unchanged`.
- A run that reports `installed`, rewrites `installedAt`, or updates one mtime fails.

**Oracle**: The full-tree snapshot and the record bytes.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts`; the snapshot equality and the disposition.

#### TC-GH415-DEF-010 - A failed definitions write leaves previous bytes and advances no group

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-5, NFR-5, RSK-3, F-11
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; the delivered fault port or an injected file port whose Nth `copyStaged`/`writeStaged` fails
**Tags**: @backend, @fault, @negative

**Preconditions**:
- A destination at revision W; a running build at X whose set differs in at least three files.

**Steps**:
1. Fail the write of the second differing file.
2. Assert every destination file that was not the target still holds its previous bytes, and the target holds its previous bytes (never a partial file).
3. Assert the record group still names W (not advanced) and the disposition is `failed` (or `blocked` where the failure is a refusal).
4. Assert the run's artifact outcome is the delivered one and the exit code is unchanged.

**Expected Outcome**:
- Per-file staged rename means no destination file is observed partially written; the group is not advanced; the condition is reported.
- A group that names X after a partial set fails the record assertion.

**Oracle**: Byte comparison of every destination entry before and after; the record bytes.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts`; the fault arm name and the destination diff.

#### TC-GH415-DEF-011 - A hand-edited product file is overwritten; a non-product edit is reported first

**Scenario Type**: Corner Case
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-4, AC-9, RSK-5, F-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; fixture "edited set"
**Tags**: @backend, @install, @hand-edit

**Preconditions**:
- A destination at X with one product file edited and one non-product file added.

**Steps**:
1. Run `install status`; assert the condition is `modified` and the differing name is reported.
2. Run `install` at X; assert the product file is restored to X's content and the non-product file is byte-identical.
3. Assert the record group is X's and status is `current`.

**Expected Outcome**:
- The product's own names are overwritten (intended ownership); the non-product name is never touched; the edit is reported before it is replaced.
- Removing the non-product file, or leaving the product edit in place, fails by name.

**Oracle**: The content of the named product file and the sentinel hash.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts`; the status condition and the after-hashes.

#### TC-GH415-DEF-012 - A stale product name is retained, never pruned

**Scenario Type**: Edge Case
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-4, NG-8, F-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; fixture "non-product sentinel" plus a removed upstream name
**Tags**: @backend, @install, @no-delete

**Preconditions**:
- The destination holds a product-named file that the current source no longer ships (for example a retired command name), byte-distinct from any current file.

**Steps**:
1. Run `install` at X.
2. Assert the retired name still exists with unchanged bytes and no removal operation targeted it.
3. Assert status does not report it as a differing product name (it is not in the recorded set) and does not remove it.

**Expected Outcome**:
- The retired name is retained; the record's names are the current source's names; no unlink.
- A prune fails the byte comparison and the operation log.

**Oracle**: The sentinel's bytes and the port's removal log.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts`; the sentinel hash.

#### TC-GH415-DEF-013 - Only `install` touches definitions; rollback, uninstall, purge, migrate do not

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-17, AC-18, DEC-8
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; delivered family entry points via `tests/behaviour/install-family-surface.test.ts`
**Tags**: @backend, @install, @boundary

**Preconditions**:
- A completed install at X; an instrumented file port that records reads and writes inside the definitions destination.

**Steps**:
1. Invoke `install rollback`, `install uninstall`, `install purge --confirmed`, and `install migrate` in turn.
2. Assert none opened a definition file for writing, renamed it, or removed it; reads are permitted only where the command already reads destination facts.
3. Assert the definitions destination snapshot is unchanged after each command.

**Expected Outcome**:
- The four members leave the definitions destination untouched; removal remains the shell uninstaller's act.
- Any write/unlink in the destination during a non-`install` member fails by command and path.

**Oracle**: The operation log and the destination snapshot per command.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts` and the family-surface suite.

#### TC-GH415-DEF-014 - A source with no `*.md` is unavailable, never a vacuous success

**Scenario Type**: Negative
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-12, F-2, DM-2, DM-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-source.test.ts` (new)
**Tags**: @backend, @negative, @source

**Preconditions**:
- A stable checkout at X whose `.opencode/agents` and `.opencode/commands` exist but contain no `*.md`.

**Steps**:
1. Run `install`.
2. Assert the disposition is `unavailable` (not `installed` with zero files) and the destination is not created.
3. Assert the record group is absent/unchanged and the remedy is the bootstrap path.

**Expected Outcome**:
- `unavailable`, zero writes, zero files copied; an empty source cannot pass as a success.
- A vacuous `installed` with an empty set fails this case.

**Oracle**: The disposition and the destination listing.
**Evidence**: `bun test tests/behaviour/install-definitions-source.test.ts`.

#### TC-GH415-SRC-001 - A checkout at another commit reports revision-mismatch and writes nothing

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-11, F-2, F-11, NFR-10, RSK-2, DM-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-source.test.ts`; fixture "moved checkout"
**Tags**: @backend, @source, @negative

**Preconditions**:
- The artifact was built at X; the resolvable checkout's current commit is Y; the destination is seeded at revision W with a record naming W.

**Steps**:
1. Run `install`.
2. Assert no definition file is written and the destination bytes are unchanged.
3. Assert the disposition is `revision-mismatch` and the output names both X and Y.
4. Assert the record group still names W and the exit code is the delivered install outcome.

**Expected Outcome**:
- Nothing written; both revisions named; group unchanged; no new identity or exit code.
- A run that installs Y's definitions (or X's from a Y checkout) fails.

**Oracle**: The fake git commit read; the destination snapshot; the record bytes.
**Evidence**: `bun test tests/behaviour/install-definitions-source.test.ts`; the captured lines naming both revisions.

#### TC-GH415-SRC-002 - No resolvable checkout or an unperformable read reports unavailable and the binary still installs

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-12, F-2, F-11, DEC-4, RSK-1, DM-2, DM-6
**Test Type(s)**: E2E (in-process seam) + Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-source.test.ts`; fixtures "no checkout" and "git unreadable"; `tests/checks/install-lifecycle-e2e.test.ts` for the copied-artifact arm
**Tags**: @backend, @source, @negative

**Preconditions**:
- Arm A (no checkout): the running artifact lives in a scratch directory with no git metadata; the record names no usable `sourceCheckout`.
- Arm B (read cannot be performed): a stable candidate would resolve, but the read mechanism is absent or errors (no `git` on `PATH`, or a command that exits non-zero), injected through the git port.

**Steps**:
1. Arm A: run `install`.
2. Arm A: assert the binary is installed at the brand install path with a `current` artifact record; assert the definitions disposition is `unavailable` with cause `no-source`, the output names the cause and the bootstrap remedy (`scripts/install.sh --global` from a clone, then rebuild and install), and the exit code is 0.
3. Arm B: run `install`; assert the binary installs at the delivered outcome and exit code, the definitions disposition is `unavailable` with cause `git-unreadable`, nothing is written to the destination, and the report is terminal (no later candidate read).
4. In both arms, run `install status`; assert it reports the destination's true condition — one of `current`, `stale`, `modified`, `unknown`, or `absent` — with the remedy, never `unavailable`.

**Expected Outcome**:
- The binary installs as delivered in both arms; the definitions are `unavailable` with the correct cause (`no-source` / `git-unreadable`), nothing written, no refusal, no new identity.
- `unavailable` appears only as an install disposition, never as a status condition; a run that refuses the artifact install, or a status that reports `unavailable`, fails.

**Oracle**: The artifact destination and record; the disposition and cause; the status condition; the exit code.
**Evidence**: `bun test tests/behaviour/install-definitions-source.test.ts tests/checks/install-lifecycle-e2e.test.ts`; the two arm results.

#### TC-GH415-SRC-003 - A dirty definition source reports source-dirty naming both paths

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-22, F-2, F-5, F-11, NFR-10, RSK-13, DM-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-source.test.ts`; fixture "dirty source"
**Tags**: @backend, @source, @negative

**Preconditions**:
- A real fixture checkout at X (created by `createFixtureCheckouts`) with one modified tracked definition under `.opencode/agents` and one untracked definition under `.opencode/commands`; the running identity is X; the destination is seeded at W with a record naming W.

**Steps**:
1. Run `install`.
2. Assert zero definition files are written and the destination is byte-unchanged.
3. Assert the disposition is `source-dirty` and the output names both offending paths.
4. Assert the record group still names W and the binary installed at the delivered outcome and exit code (0).
5. Run `install status`; assert it reports the destination's true condition (`stale` here), not a false success.

**Expected Outcome**:
- `source-dirty`, both paths named, zero writes, group unchanged, binary installed, exit 0; status truthful.
- A run that installs the working tree's content, or advances the group, fails.

**Oracle**: The real `git status --porcelain --ignored` over the two source directories; the destination snapshot; the record bytes.
**Evidence**: `bun test tests/behaviour/install-definitions-source.test.ts`; the two named paths and the status condition.

#### TC-GH415-SRC-004 - Every non-empty path-scoped status form is source-dirty

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-22, F-2, NFR-10, RSK-13, DM-2, DM-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-source.test.ts`; fixture "dirty source" variants
**Tags**: @backend, @source, @negative

**Preconditions**:
- A clean fixture checkout at X; seven independent mutation arms, each applied to a fresh copy: (a) unstaged tracked modification, (b) staged modification, (c) staged addition, (d) staged rename, (e) deletion, (f) untracked file, (g) ignored file matched by a `.gitignore` rule already committed at X (the rule is tracked, so only the ignored file makes the status non-empty).

**Steps**:
1. For each arm, run `install` and assert the disposition is `source-dirty` with zero destination writes.
2. Assert the reported offending path matches the mutated path.
3. Assert a clean control copy yields `installed` (non-vacuity: the detector is not always dirty).

**Expected Outcome**:
- All seven non-empty forms are `source-dirty`; the clean control installs; the rule is total without a case list in the implementation.
- Any form that installs, or reports a different disposition, fails by arm name.

**Oracle**: The real path-scoped `git status` output per arm; the destination snapshot.
**Evidence**: `bun test tests/behaviour/install-definitions-source.test.ts`; one named assertion per arm.

#### TC-GH415-SRC-005 - A reverted source installs X; a committed source needs a rebuilt artifact

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-22, F-2, F-5, NFR-10, RSK-13
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-source.test.ts`; fixtures "clean-then-rerun (revert arm)" and "commit arm"
**Tags**: @backend, @source, @happy

**Preconditions**:
- The dirty-source fixture from TC-GH415-SRC-003 (or a fresh copy), at X with one modified tracked and one untracked definition.

**Steps**:
1. **Revert arm.** Run `install`; assert `source-dirty` and zero writes.
2. Revert the modified file and remove the untracked file so the path-scoped status is empty and `HEAD` is still X (for example `git checkout -- .` plus deleting the untracked file).
3. Re-run the **same artifact's** `install`.
4. Assert X's set is installed, the record group advances to X, and status reads `current`.
5. **Commit arm** (a fresh copy of the dirty fixture). Run `install`; assert `source-dirty` and zero writes. Commit the edits as a new commit Y, so `HEAD` moves from X to Y.
6. Run the **same artifact's** `install`; assert `revision-mismatch` naming X and Y, zero definition files written, and the group unchanged.
7. Rebuild at Y (`bun run build:binary`) and run the **new build's** `install`.
8. Assert Y's set is installed, the record group advances to Y, and status reads `current`.

**Expected Outcome**:
- The revert arm succeeds at X with the same artifact; the commit arm correctly reports `revision-mismatch` for the same artifact and succeeds only with a rebuilt artifact at Y.
- A case that expects the same artifact to install after a commit fails the commit equality; a run that needs a different command or flag fails both arms.

**Oracle**: The path-scoped status and `HEAD` per arm; the destination content; the record group; the two artifact identities.
**Evidence**: `bun test tests/behaviour/install-definitions-source.test.ts`; the two arm results and the two record revisions.

#### TC-GH415-SRC-006 - The recorded source fallback and the two local git reads

**Scenario Type**: Corner Case
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-12, F-2, NFR-3, DM-2, DM-7, RSK-1
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-source.test.ts`; the fake git port records every call
**Tags**: @backend, @source, @ports

**Preconditions**:
- Arm 1: the artifact's directory resolves to no stable checkout; the record's `sourceCheckout` resolves to a stable checkout at X with an empty path-scoped status.
- Arm 2: neither resolves.
- Arm 3: the artifact directory resolves at X; the recorded checkout is at Y (the artifact directory wins).

**Steps**:
1. In arm 1, run `install`; assert the source is accepted from the record and the set is installed at X.
2. In arm 2, assert `unavailable` and zero writes.
3. In arm 3, assert X is used and no Y content is written.
4. In every arm, assert the git port's commit read and path-scoped status read were issued **at most once each per run**: exactly once each when a candidate checkout resolves, zero when none does, and **no candidate is read after a resolved candidate has been judged** (arm 3 reads the artifact directory and never the recorded Y). Assert no remote/network invocation exists on the port.

**Expected Outcome**:
- Artifact directory first, recorded checkout second; only a non-resolving candidate falls through; at most one commit read and one path-scoped status read per run; local only.
- A read of the recorded checkout after the artifact directory resolved, a second read of either kind, a status read without the ignored flag, or a network call fails.

**Oracle**: The fake git port's call log and the resolved source path.
**Evidence**: `bun test tests/behaviour/install-definitions-source.test.ts`; the call counts.

#### TC-GH415-STA-001 - `current`: the recorded set matches the running build and the destination

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-9, F-6, DM-4, NFR-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-status-definitions.test.ts` (new)
**Tags**: @backend, @status

**Preconditions**:
- A completed install at X; the record group names X and the destination digest matches.

**Steps**:
1. Run `install status` (text and `--json`).
2. Assert the definitions group reports `current`, the recorded revision X, and the declared destination root and subdirectories.
3. Assert no remedy line is printed and the exit code is 0.

**Expected Outcome**:
- `current`, one definitions line, no remedy, exit 0.
- A `current` report that omits the destination or invents a remedy fails.

**Oracle**: The record group and the recomputed destination digest.
**Evidence**: `bun test tests/behaviour/install-status-definitions.test.ts`; the captured line and JSON group.

#### TC-GH415-STA-002 - `stale`: both revisions and the repair command, exit 0

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-2, AC-9, F-6, DEC-3, DM-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-status-definitions.test.ts`; fixture "older set"
**Tags**: @backend, @status

**Preconditions**:
- The destination matches its record (digest equal) but the record's revision is W while the running build is X.

**Steps**:
1. Run `install status`.
2. Assert `stale`, both W and X named, the destination named, and one remedy line naming `<invoked identity> install`.
3. Assert exit 0.
4. Run the remedy command and then status; assert `current` (this is the AC-2 repair proof, shared with TC-GH415-DEF-003).

**Expected Outcome**:
- `stale`, both revisions, one remedy, exit 0; after the repair, `current`.
- A report that names only one revision, exits 1, or omits the remedy fails.

**Oracle**: The record revision vs the running identity; the destination digest.
**Evidence**: `bun test tests/behaviour/install-status-definitions.test.ts`; the two status captures.

#### TC-GH415-STA-003 - `modified`: the destination differs from its record at the same revision

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-9, F-6, RSK-3, RSK-5, DM-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-status-definitions.test.ts`; fixture "edited set"
**Tags**: @backend, @status, @negative

**Preconditions**:
- The record group names X (equal to the running build); one recorded destination file's content differs from the record's digest.

**Steps**:
1. Run `install status`.
2. Assert `modified`, the destination named, and the differing count or names reported.
3. Assert the remedy names the one command and the exit code is 0.
4. Replace the file with the recorded content; assert the next status is `current`.

**Expected Outcome**:
- `modified` with the differing names; remedy present; exit 0; repair by re-install.
- A `current` report with a mismatched digest fails.

**Oracle**: The recomputed digest over the recorded names.
**Evidence**: `bun test tests/behaviour/install-status-definitions.test.ts`; the differing name list.

#### TC-GH415-STA-004 - `unknown`: no readable group, unattributed and remedied

**Scenario Type**: Negative
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-9, F-6, RSK-9, DM-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-status-definitions.test.ts`; record fixtures with and without the group
**Tags**: @backend, @status, @negative

**Preconditions**:
- Three arms: a record with no definitions group; an unreadable record; a record whose group was dropped by an older binary at its next write.

**Steps**:
1. Run status on each arm.
2. Assert `unknown` in all three, with the destination reported as unattributed and the remedy present.
3. Assert exit 0 and that no record was written (the status read is not repair).

**Expected Outcome**:
- `unknown` for every unattributable state; the destination still named; no write.
- A missing group reported as `current` or `absent` (when the destination holds files) fails.

**Oracle**: The record's parsed shape and the destination listing.
**Evidence**: `bun test tests/behaviour/install-status-definitions.test.ts`; the three arm results.

#### TC-GH415-STA-005 - `absent` and the declared evaluation order

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-9, F-6, RSK-12, DM-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-status-definitions.test.ts`
**Tags**: @backend, @status, @negative

**Preconditions**:
- Arm 1: the record group names X, and none of the recorded names exist at the destination (the directory is empty or absent).
- Arm 2: no group and no `*.md` at the destination.
- Arm 3: the destination holds only some of the recorded names, with the digest differing (the control for the order).

**Steps**:
1. Run status on arms 1 and 2.
2. Assert `absent` on both, with the destination named and the remedy present.
3. Assert the emptied destination reports `absent`, not `modified`, proving the declared order (`absent` before the digest comparison).
4. Run status on arm 3; assert `modified` (at least one recorded name is present and the digest differs).
5. Assert exit 0 on every arm.

**Expected Outcome**:
- `absent` when none of the recorded names exist (or, with no group, no `*.md`); `modified` when at least one exists and the digest differs; the emptied destination never reports `modified`.
- A status that tests the digest before absence fails arm 1.

**Oracle**: The destination listing against the recorded names; the declared evaluation order (spec §5.1.6).
**Evidence**: `bun test tests/behaviour/install-status-definitions.test.ts`; the three arm conditions.

#### TC-GH415-STA-006 - Status is read-only, bounded, and silent on network, build, harness, and daemon

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-9, NFR-4, F-6, §21
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-status-definitions.test.ts`; existing zero-write posture pattern from `tests/checks/install-lifecycle-dryrun.test.ts`
**Tags**: @backend, @status, @posture

**Preconditions**:
- A completed install; a recording daemon port; a file port that records every operation; an import scan over the status path.

**Steps**:
1. Snapshot the whole scratch tree (paths, sizes, `mtimeNs`, modes) around `install status` (text and `--json`).
2. Assert the snapshot is identical and the daemon port's log is empty.
3. Assert the status path reads the record and at most the recorded destination entries, and issues no build/harness process (port/child-process log empty).
4. Scan the status path's imports for network and child-process seams; assert none.
5. Record the wall-clock run; assert ≤ 2 s on the reference host.

**Expected Outcome**:
- Zero writes, zero daemon calls, zero network/build/harness calls, ≤ 2 s.
- Any write, daemon read, or network import fails by name.

**Oracle**: The full-tree snapshot, the port logs, the import scan, and the recorded duration.
**Evidence**: `bun test tests/behaviour/install-status-definitions.test.ts`; the duration in §10.

#### TC-GH415-DEST-001 - Non-product entries are byte-identical in both subdirectories

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-4, F-4, NFR-2, RSK-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-destination.test.ts` (new); fixture "non-product sentinel"
**Tags**: @backend, @preservation

**Preconditions**:
- One non-product `agents/*.md` and one `commands/*.md`, each byte-distinct from every product file; a completed install destination or an empty one.

**Steps**:
1. Hash both sentinels.
2. Run `install`.
3. Re-hash both sentinels; assert equality.
4. Assert the sentinels' `mtimeNs` and modes are unchanged.

**Expected Outcome**:
- Byte-identical sentinels in both subdirectories, including mtime and mode.
- A rewrite of identical bytes with a new mtime fails the snapshot arm.

**Oracle**: SHA-256 and `stat` facts of both sentinels.
**Evidence**: `bun test tests/behaviour/install-definitions-destination.test.ts`; the four hashes/stat lines.

#### TC-GH415-DEST-002 - No entry outside the 45 names is opened, renamed, or removed

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-4, F-4, NFR-2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-destination.test.ts`; the instrumented file port
**Tags**: @backend, @ports, @preservation

**Preconditions**:
- The file port records every `writeStaged`, `copyStaged`, `rename`, and `remove` target.

**Steps**:
1. Run `install` into a destination holding the product set plus non-product and retired entries.
2. Assert every operation whose target is under the definitions destination names one of the source's 45 basenames.
3. Assert no operation targets a non-product or retired name; assert `remove` was never called inside the destination.
4. Plant a control: a deliberately wrong implementation that removes the retired name makes the assertion fail by that name.

**Expected Outcome**:
- Every destination operation is scoped to a product name; no removal.
- An operation on a non-product path, or any `remove` under the destination, fails by path.

**Oracle**: The port's operation log filtered to the destination prefixes.
**Evidence**: `bun test tests/behaviour/install-definitions-destination.test.ts`; the filtered log.

#### TC-GH415-DEST-003 - A symlink or directory at a product name is blocked by name

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-5, F-4, DEC-5, RSK-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-destination.test.ts`; fixture "non-product sentinel"
**Tags**: @backend, @preservation, @negative

**Preconditions**:
- Destination `agents/pm.md` is a symlink to a foreign target; destination `commands/check.md` is a directory; the rest of the product set is absent or older.

**Steps**:
1. Run `install`.
2. Assert the symlink is still a symlink to the same target and the directory is still a directory with its content.
3. Assert both names are reported `blocked` by name, the other names were written, and the record group was not advanced.
4. Assert status reports the destination's true condition, not `current`.

**Expected Outcome**:
- Not followed, not replaced; `blocked` by name; the rest continue; group not advanced.
- A followed symlink (foreign target modified) or a replaced directory fails.

**Oracle**: `lstat` of both entries, the foreign target's bytes, the record bytes.
**Evidence**: `bun test tests/behaviour/install-definitions-destination.test.ts`; the blocked names and the lstat assertions.

#### TC-GH415-DEST-004 - The Claude Code directory is byte-identical and never written by the lifecycle

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-14, F-3, F-10, NFR-8, NG-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-destination.test.ts`; `tests/structure/install-launcher.test.ts` for the harness scope
**Tags**: @backend, @harness, @preservation

**Preconditions**:
- A scratch `HOME/.claude` holding a sentinel tree; a scratch `~/.config/opencode` destination.

**Steps**:
1. Snapshot `HOME/.claude`.
2. Run `install` (and `install status`).
3. Assert the snapshot is identical and no operation targeted any path under `HOME/.claude`.
4. Assert the same for the shell installer with `--tool opencode` (default).

**Expected Outcome**:
- Byte-identical Claude tree; only `--tool claude`/`--tool all` writes it (asserted in TC-GH415-SHELL-010).
- Any write under `.claude` from the lifecycle fails by path.

**Oracle**: The Claude tree snapshot and the operation log.
**Evidence**: `bun test tests/behaviour/install-definitions-destination.test.ts` and `bash scripts/.tests/test-install.sh`.

#### TC-GH415-DEST-005 - With the override unset, all three surfaces resolve the home default

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-21, F-3, DEC-2, DEC-13, NFR-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/install-destination-equality.test.ts` (new; spawns the two shell resolvers) + `scripts/.tests/test-install.sh` + `scripts/.tests/test-uninstall.sh`; fixture "destination equality"
**Tags**: @backend, @bash, @destination

**Preconditions**:
- A scratch `HOME`; `OPENCODE_GLOBAL_DIR` unset; the three resolvers reachable from their own surface.

**Steps**:
1. Resolve the lifecycle's definitions destination from the install outcome (or runtime fact); assert `<home>/.config/opencode/agents` and `/commands`.
2. Source `scripts/install.sh` and resolve the seed root in a fresh shell; assert the same root.
3. Source `scripts/uninstall.sh` and resolve its removal root; assert the same root.
4. Assert the three resolved strings are equal (the fixture's one assertion).

**Expected Outcome**:
- All three resolve `<home>/.config/opencode` with `agents/` and `commands/`; one root.
- Any surface resolving a different root fails by surface name.

**Oracle**: The three resolved strings compared for equality.
**Evidence**: `bun test tests/checks/install-destination-equality.test.ts`; `bash scripts/.tests/test-install.sh`; `bash scripts/.tests/test-uninstall.sh`.

#### TC-GH415-DEST-006 - With the override set, all three surfaces resolve it and none reads XDG

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-21, F-3, DEC-2, DEC-13, RSK-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: same three surfaces; plus a source scan of the lifecycle and both scripts
**Tags**: @backend, @bash, @destination, @xdg

**Preconditions**:
- A scratch `OPENCODE_GLOBAL_DIR` outside `HOME`; a scratch `XDG_CONFIG_HOME` set to a third directory.

**Steps**:
1. Assert all three surfaces resolve the `OPENCODE_GLOBAL_DIR` root.
2. Assert none writes under the `XDG_CONFIG_HOME` directory (tree snapshot).
3. Scan the lifecycle destination derivation and both scripts for an `XDG_CONFIG_HOME` read; assert none.
4. Assert the explicit outside-home override is named in the install output and the status report.

**Expected Outcome**:
- One override governs all three; XDG is not read anywhere; the override is named, not silently used.
- A lifecycle-only XDG rung, or an unnamed outside-home write, fails.

**Oracle**: The three resolved strings; the XDG tree snapshot; the source scan.
**Evidence**: The three suite runs plus the grep output.

#### TC-GH415-DEST-007 - Every write lands under home, config root, or destination

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: NFR-8, F-3, §21
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-destination.test.ts`; the operation log
**Tags**: @backend, @security, @preservation

**Preconditions**:
- An instrumented file port recording every mutating call's absolute path.

**Steps**:
1. Run `install` and `install status` with the default home and with an explicit destination under home.
2. Assert every mutating path starts with the home directory, the config root, or the destination root.
3. Repeat with an explicit `OPENCODE_GLOBAL_DIR` outside home; assert the path is admitted, named in output and status, and no other outside-home path is written.

**Expected Outcome**:
- Writes are confined to the three declared roots; an explicit outside-home override is the only exception and is named.
- Any other outside-home write fails by path.

**Oracle**: The operation log's absolute paths.
**Evidence**: `bun test tests/behaviour/install-definitions-destination.test.ts`; the logged path set.

#### TC-GH415-SHELL-001 - The global install's help states the default, selector, destination, and copy rule

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-6, F-9, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh` (help block)
**Tags**: @bash, @installer, @help

**Preconditions**:
- `scripts/install.sh --help` exits 0.

**Steps**:
1. Capture `--help`.
2. Assert it states `main-tools` as the default branch and the selector (`--branch <name>` and `ADOS_BRANCH`), with `main` named as the public baseline.
3. Assert it states the destination root (`OPENCODE_GLOBAL_DIR`, otherwise `<home>/.config/opencode`) with `agents/` and `commands/`.
4. Assert it states the copy-by-name and no-delete rule and that only the selected harness's directory is written.

**Expected Outcome**:
- All five statements present; no stale `(default: main)` string.
- A missing statement fails by its label.

**Oracle**: The printed help block.
**Evidence**: `bash scripts/.tests/test-install.sh`; the captured help in the test.

#### TC-GH415-SHELL-002 - The default global run clones/updates main-tools and reports branch and commit

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-7, F-9, DEC-7, RSK-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh` (global branch block)
**Tags**: @bash, @installer, @branch

**Preconditions**:
- A stub `git` on `PATH` that records argv and simulates clone/update; no real network; `ADOS_BRANCH` unset.

**Steps**:
1. Run the global mode with no branch argument.
2. Assert the clone/update argv names `main-tools`.
3. Assert the run prints the branch (`main-tools`) and the resulting commit on every run, including the default.
4. Set `ADOS_BRANCH=main`; assert the run uses and prints `main`.

**Expected Outcome**:
- `main-tools` by default; branch and commit printed unconditionally; `ADOS_BRANCH` selects.
- A run silent about the branch, or cloning `main` by default, fails.

**Oracle**: The mocked `git` argv log and the run's stdout.
**Evidence**: `bash scripts/.tests/test-install.sh`; the argv capture.

#### TC-GH415-SHELL-003 - `--branch main` selects the public baseline and is reported

**Scenario Type**: Happy Path
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-7, F-9, DEC-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh`
**Tags**: @bash, @installer, @branch

**Preconditions**:
- The same stub `git`.

**Steps**:
1. Run the global mode with `--branch main`.
2. Assert the clone/update argv names `main` and the run prints `main` and the commit.
3. Assert `-b main` behaves the same (the short form).

**Expected Outcome**:
- `main` selectable through both spellings and reported.
- A run that ignores the flag, or still uses `main-tools`, fails.

**Oracle**: The argv log and stdout.
**Evidence**: `bash scripts/.tests/test-install.sh`.

#### TC-GH415-SHELL-004 - The raw URL and the clone share one declared default branch

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-8, F-9, DEC-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh`; source/doc scan of `scripts/install.sh`, `README.md`, and `doc/guides/onboarding-existing-project.md`
**Tags**: @bash, @installer, @help

**Preconditions**:
- None beyond the delivered script and the two documentation files.

**Steps**:
1. Assert the script declares exactly one default-branch value and that both the clone and the raw URL derive from it (no duplicated `main`/`main-tools` literal).
2. Capture the help's one-liner and the documented one-liners in `README.md` and `doc/guides/onboarding-existing-project.md`; assert **every** raw URL path segment is the declared default (`main-tools`), allowing both files.
3. Assert both documents state `--branch main` as the selector for the public baseline.
4. Assert the `-b feat/...` example still overrides the branch.

**Expected Outcome**:
- One declaration feeds the clone and every documented one-liner; all documented one-liners fetch the script from `main-tools`; `main` is documented as selectable.
- A second hardcoded `main` in the raw URL, or a documented one-liner left at `main`, fails the single-declaration/one-liner assertion.

**Oracle**: The script's declaration, the printed help, and the two documents' one-liners.
**Evidence**: `bash scripts/.tests/test-install.sh`; the grep/argv assertions across the three files.

#### TC-GH415-SHELL-005 - Delegation compares the 7-character token prefix with full HEAD, not `--short`

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-19, F-10, DEC-9, RSK-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh` (delegation block)
**Tags**: @bash, @installer, @delegation

**Preconditions**:
- A stub `git` whose `rev-parse HEAD` returns the 40-character commit and whose `rev-parse --short HEAD` returns **nine** characters (the reference host's configured length), plus a stub artifact whose `--version` prints a token with the seven-character commit prefix and an optional `-dirty` suffix.
- The stub artifact's `install` writes a marker file, so delegation is observable without building.

**Steps**:
1. Run the global mode with an equal artifact (token prefix matches `HEAD`); assert the stub's `install` ran (marker exists) and no seed happened.
2. Repeat with the token carrying `-dirty`; assert it still delegates.
3. Repeat with a token whose seven characters differ from `HEAD`; assert no artifact install, no seed behind a managed install, and the rebuild command named.
4. Repeat with the stub `--short` configured to seven characters; assert the same delegation verdict (the comparison is not accidentally `--short`-shaped).
5. Assert the comparison never performs string equality against the `--short` value (the nine-character value is present in the environment but irrelevant).

**Expected Outcome**:
- Delegation on a matching seven-character prefix of the full commit, with and without `-dirty`; no delegation on a mismatch; independent of `--short` length.
- A `--short`-equality implementation delegates nothing when `--short` is nine characters, failing arm 1; a stale artifact is never installed.

**Oracle**: The marker file, the argv log, and the artifact stub's `--version` output.
**Evidence**: `bash scripts/.tests/test-install.sh`; five named arms.

#### TC-GH415-SHELL-006 - No equal artifact and no managed install seeds the bootstrap set

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-19, F-10, DEC-9, RSK-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh` (seed block)
**Tags**: @bash, @installer, @seed

**Preconditions**:
- A mock checkout carrying `.opencode/agents` and `.opencode/commands`; a brand-install-path probe that resolves to nothing (a stub `bun` answering an absent path, with a CLI entry present); a fresh scratch `OPENCODE_GLOBAL_DIR`.

**Steps**:
1. Run the global mode.
2. Assert no artifact was installed; assert the run names the two commands that produce one (`bun run build:binary`, then `dist/<binary-name> install`).
3. Assert the definitions were seeded by name into `agents/` and `commands/`, with a non-product sentinel retained.
4. Assert the run reports the branch, the commit, and the bootstrap state; re-run and assert zero byte changes.

**Expected Outcome**:
- No artifact; the seed written; the two commands named; branch/commit reported; idempotent second run.
- A run that installs an artifact, or seeds behind a managed install, fails.

**Oracle**: The destination tree, the marker absence, and stdout.
**Evidence**: `bash scripts/.tests/test-install.sh`.

#### TC-GH415-SHELL-007 - A managed install withholds the seed and names `install`

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-19, F-10, RSK-9, DEC-9
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh`
**Tags**: @bash, @installer, @seed, @negative

**Preconditions**:
- Three arms: a compiled artifact at the brand install path; a non-launcher content at that path owned by the lifecycle (the installed artifact form); a record that names a managed install while the path holds the artifact.
- A probe that resolves each path through the delivered read-free self-description.

**Steps**:
1. Run the global mode on each arm.
2. Assert no definition was seeded and no destination entry changed.
3. Assert `install` is named as the update path.
4. Assert detection used what is at the path, not the record: a damaged/absent record with an artifact present still withholds the seed.

**Expected Outcome**:
- No seed behind a managed install; `install` named; record-independent detection.
- A seed written, or a record-only detection, fails.

**Oracle**: The destination tree and the detection source (the self-description probe).
**Evidence**: `bash scripts/.tests/test-install.sh`; the three arm assertions.

#### TC-GH415-SHELL-008 - An unresolvable install-path probe seeds and reports "could not determine"

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-19, F-10, RSK-7, DEC-9
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh`
**Tags**: @bash, @installer, @seed, @negative

**Preconditions**:
- Two arms: no Bun on `PATH`; and Bun present but no CLI entry in the checkout.

**Steps**:
1. Run the global mode on each arm.
2. Assert the definitions were seeded as delivered (the same sources, by name, no delete).
3. Assert the run reports that the managed-install state could not be determined.
4. Assert the run does not fail (exit 0) and never reports that no managed install exists.

**Expected Outcome**:
- Seed performed; "could not determine" reported; bootstrap never fails; no false "no managed install" claim.
- A failed bootstrap, or a claim that no managed install exists, fails.

**Oracle**: stdout and the seeded destination.
**Evidence**: `bash scripts/.tests/test-install.sh`; the two arms.

#### TC-GH415-SHELL-009 - Foreign content at the brand install path withholds the seed and is untouched

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-19, F-10, RSK-7, DEC-9, TDR-0044 C-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh`; the delivered launcher-guard fixtures
**Tags**: @bash, @installer, @seed, @negative

**Preconditions**:
- Four arms at the resolvable brand install path: a foreign file, a symlink, a directory, and an executable script this installer did not write. The probe resolves; the content is neither the delivered launcher nor a compiled artifact.

**Steps**:
1. Run the global mode on each arm.
2. Assert nothing was seeded and `install` is named as the update path.
3. Assert the path's content is byte-identical (or the symlink/directory shape is unchanged).
4. Assert the predicate is what is at the path, never the record: a record that names a managed install does not change the outcome.

**Expected Outcome**:
- No seed; `install` named; foreign content untouched; record-independent.
- A seed behind foreign content, or a modified/removed entry, fails.

**Oracle**: The path's lstat/bytes and the destination tree.
**Evidence**: `bash scripts/.tests/test-install.sh`; four arms.

#### TC-GH415-SHELL-010 - Only the selected harness's directory is written

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-14, AC-19, F-10, NG-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh` (tool block)
**Tags**: @bash, @installer, @harness

**Preconditions**:
- Scratch `OPENCODE_GLOBAL_DIR` and scratch `CLAUDE_GLOBAL_DIR`.

**Steps**:
1. Run with the default (no `--tool`); assert only the OpenCode directory is written.
2. Run with `--tool opencode`; assert the same.
3. Run with `--tool claude`; assert only the Claude directory is written.
4. Run with `--tool all`; assert both.
5. Assert the lifecycle never writes the Claude directory (shared with TC-GH415-DEST-004).

**Expected Outcome**:
- The default and `--tool opencode` write only the OpenCode directory; the Claude directory is written only on explicit request.
- A default run writing `.claude` fails by path.

**Oracle**: Both destination trees per arm.
**Evidence**: `bash scripts/.tests/test-install.sh`.

#### TC-GH415-SHELL-011 - The seed copies by name, deletes nothing, and reports branch and commit

**Scenario Type**: Happy Path
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-4, AC-19, F-10, NFR-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-install.sh`
**Tags**: @bash, @installer, @seed, @preservation

**Preconditions**:
- A seeded destination pre-populated with an unrelated `agents/my-notes.md` and a prior-layout entry.

**Steps**:
1. Seed from the mock checkout.
2. Assert each source `*.md` exists at the same basename in the matching subdirectory.
3. Assert the unrelated and prior-layout entries are byte-identical and the removal counter is zero.
4. Assert the seed reports the branch and the commit it seeded from.

**Expected Outcome**:
- Copy by name; nothing removed; branch and commit printed.
- A glob copy that misses a file, or any removal, fails.

**Oracle**: The destination listing, sentinel hashes, and stdout.
**Evidence**: `bash scripts/.tests/test-install.sh`.

#### TC-GH415-LIFE-001 - The definitions dry-run plans without writing

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-13, F-7, NFR-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/install-lifecycle-dryrun.test.ts` (extend the delivered `TC-INST-060` with a definitions arm)
**Tags**: @backend, @dry-run, @install

**Preconditions**:
- A resolvable source at X; an empty scratch `HOME`; no definitions destination directory exists.

**Steps**:
1. Snapshot the scratch tree, including the absence of the destination directory.
2. Run `install --dry-run`.
3. Assert the snapshot is identical, including `HOME` and the config root; assert the destination directory was not created.
4. Assert the plan names the destination, the resolved source revision, the source file count, and the would-be disposition.
5. Repeat with a dirty source and with a blocked name; assert the plan names the offending paths and the blocked names, still writing nothing.

**Expected Outcome**:
- Zero directories, zero files, zero record writes; plan content complete for the `installed`, `unchanged`, `adopted`, `unavailable`, `revision-mismatch`, `source-dirty`, and `blocked` would-be dispositions.
- A created destination directory, or a touched record, fails the snapshot.

**Oracle**: The full-tree snapshot and the printed plan lines.
**Evidence**: `bun test tests/checks/install-lifecycle-dryrun.test.ts`; the snapshot equality and the plan capture.

#### TC-GH415-LIFE-002 - Rollback leaves definitions untouched, preserves the group, and status reads stale

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-17, F-6, DEC-8, OQ-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; `tests/behaviour/install-replace.test.ts` rollback arm extended
**Tags**: @backend, @rollback, @boundary

**Preconditions**:
- An install at X, then an install at Y (so the slot holds X); the definitions are at Y with a group naming Y.

**Steps**:
1. Run `install rollback`.
2. Assert the artifact rolls back to X and the definitions destination is byte-unchanged, with the group still naming Y.
3. Run `install status`; assert `stale`, naming Y (installed) and X (running), with the remedy.

**Expected Outcome**:
- Definitions untouched; group preserved; `stale` with both revisions and the remedy.
- A rollback that rewrites or removes a definition file, or advances the group, fails.

**Oracle**: The destination snapshot and the record bytes; the status condition.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts tests/behaviour/install-replace.test.ts`.

#### TC-GH415-LIFE-003 - `install uninstall` removes no definition file

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-18, DEC-8, OQ-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/install-lifecycle-removal.test.ts` (extend `TC-INST-050..056`)
**Tags**: @backend, @uninstall, @boundary

**Preconditions**:
- A completed install; a populated definitions destination including non-product sentinels.

**Steps**:
1. Snapshot the destination.
2. Run `install uninstall` (confirmed where required).
3. Assert the destination snapshot is identical and the residual set is unchanged.
4. Assert the removal list contains no definition path.

**Expected Outcome**:
- No definition removed; the residual set unchanged; the removal matrix still excludes the definitions.
- A removed definition file fails by name.

**Oracle**: The destination snapshot and the reported removal list.
**Evidence**: `bun test tests/checks/install-lifecycle-removal.test.ts`.

#### TC-GH415-LIFE-004 - The shell uninstaller's by-name removal is not durable on a managed host

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-18, DEC-8, RSK-14
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/.tests/test-uninstall.sh` (by-name arm) + `tests/checks/install-lifecycle-removal.test.ts` (the re-creation arm)
**Tags**: @bash, @backend, @uninstall

**Preconditions**:
- A scratch `OPENCODE_GLOBAL_DIR` holding the product's 25 + 20 files plus one non-product file per directory; a managed install at the brand install path.

**Steps**:
1. Run `scripts/uninstall.sh --global`; assert exactly the product's 45 names are gone and the non-product files survive.
2. Assert `bash scripts/.tests/test-uninstall.sh` is green.
3. Run `install` on the managed host; assert the definitions set is re-created and recorded.
4. Assert the documentation states the order (`install uninstall` first when the definitions must be gone).

**Expected Outcome**:
- The shell uninstaller removes by name and nothing else; the next install re-creates the set (non-durable removal); `install uninstall` is named as the durable removal.
- A durable-removal claim, or a glob removal, fails.

**Oracle**: The destination before/after, the test suite result, and the record after the re-install.
**Evidence**: `bash scripts/.tests/test-uninstall.sh` + `bun test tests/checks/install-lifecycle-removal.test.ts`.

#### TC-GH415-LIFE-005 - The real artifact installs both artifact classes in one run

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-1, F-1, F-2, F-5, DM-1, DM-3
**Test Type(s)**: E2E
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/install-lifecycle-e2e.test.ts` (extend `TC-INST-020`)
**Tags**: @e2e, @install

**Preconditions**:
- A compiled fixture artifact built from a fixture checkout at X; a scratch `HOME`; the checkout's `.opencode/agents` and `.opencode/commands` committed and clean.

**Steps**:
1. Run the artifact's `install` from the checkout.
2. Assert the binary lands at the brand install path with a `current` record.
3. Assert the definitions destination holds the checkout's 25 + 20 files and the record's group names X.
4. Run `install status`; assert artifact `current` and definitions `current`.

**Expected Outcome**:
- Both artifact classes installed by one process; both `current`; the record describes both.
- A binary-only install (the pre-change behaviour) fails the definitions assertion.

**Oracle**: The compiled artifact's bytes, the checkout's definition hashes, and the two status groups.
**Evidence**: `bun test tests/checks/install-lifecycle-e2e.test.ts`; the recorded invocation and tree listing.

#### TC-GH415-LIFE-006 - A pre-change host gains recorded definitions on its next install

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-2, AC-10, §8.5, F-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts`; fixtures "seeded set" and "older set"
**Tags**: @backend, @install, @migration

**Preconditions**:
- Two arms: (a) a destination holding an unattributed set identical to X (the shell-seeded shape); (b) a destination holding an older set W with no group.

**Steps**:
1. Run `install` at X on each arm.
2. Arm (a): assert `adopted`, no destination write, and the group recorded.
3. Arm (b): assert the differing files are written, the group records X, and old names are retained.
4. Assert the next status is `current` on both arms, and that no migration command or flag was required.

**Expected Outcome**:
- A pre-change host gains recorded definitions on the ordinary install; no migration; both end `current`.
- A run that requires a new command, or leaves the group absent, fails.

**Oracle**: The record group and the status condition on both arms.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts`; the two arm results.

#### TC-GH415-CON-001 - The command surface stays 34 families and 10 install identities

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-15, NFR-9, NG-1, NG-2, RSK-11
**Test Type(s)**: Unit (structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/install-conformance.test.ts` (`TC-INST-100`, `TC-INST-101`); `tests/checks/install-error-domain.test.ts` (`TC-INST-105`)
**Tags**: @backend, @structure, @surface

**Preconditions**:
- The delivered registry and help inventory.

**Steps**:
1. Assert the prompt-required family count is 34 and the ordered list is unchanged.
2. Assert the install domain has exactly 10 identities with the same names and order; assert the declared identity table and the two-segment allowlist counts are unchanged.
3. Assert no new subcommand or flag exists on `install` or `install status` (grammar surface compared to the base commit).
4. Assert the help inventory's six install entries keep their shapes, with text-only changes.

**Expected Outcome**:
- 34 families, 10 identities, no new grammar; only text changed.
- A new family, identity, subcommand, or flag fails by name.

**Oracle**: The registry, the help inventory, and `INSTALL_DOMAIN_CODES`.
**Evidence**: `bun test tests/structure/install-conformance.test.ts tests/checks/install-error-domain.test.ts`.

#### TC-GH415-CON-002 - Both machine payloads stay additive and deterministic

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-15, AC-16, NFR-6, NFR-11, DM-4, DM-5
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-status-definitions.test.ts`; `tests/golden/` if a text golden exists
**Tags**: @backend, @json, @golden

**Preconditions**:
- A completed install at X.

**Steps**:
1. Capture `install --json` and `install status --json` twice over the same state; byte-compare each pair.
2. Assert every pre-existing key and its value are unchanged from the base shape; the new member/group is the only addition.
3. Assert field order is deterministic for a given machine state (JSON key order and array order).
4. Run the text renderer twice; byte-compare.

**Expected Outcome**:
- Additive only; two runs byte-identical; determinism holds for JSON and text.
- A reordered key, a changed existing value, or a second-run difference fails.

**Oracle**: The captured payloads and the base-shape key set.
**Evidence**: `bun test tests/behaviour/install-status-definitions.test.ts`; the four captures.

#### TC-GH415-CON-003 - The record reads in both directions with and without the group

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-16, NFR-6, DM-3, RSK-10
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-record.test.ts` (extend `TC-INST-040..042`); fixture `tests/fixtures/install/definitions/record.ts`
**Tags**: @backend, @record, @compatibility

**Preconditions**:
- An older record fixture without the group (exactly the base field set) and a newer fixture with it.

**Steps**:
1. Parse both with the current reader; assert both are readable records.
2. Assert the older record's absent group yields `unknown` at status (shared with TC-GH415-STA-004).
3. Serialize the older field set with the current writer; assert the output is `install.record.v1` with no invented group.
4. Assert a newer-record write read by an older reader's tolerant parse (simulated by parsing with the declared-field reader) ignores the unknown group rather than failing.

**Expected Outcome**:
- Both directions readable; the absent group is `unknown`; the older field set serializes unchanged; no rollback makes the record unreadable.
- A parse failure on an unknown group, or an invented group, fails.

**Oracle**: The two fixtures and the tolerant reader's declared-field reconstruction.
**Evidence**: `bun test tests/behaviour/install-record.test.ts`.

#### TC-GH415-CON-004 - Two reads of one state are byte-identical

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-16, NFR-11, DM-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-compatibility.test.ts` (`TC-INST-046` extended) and `tests/behaviour/install-status-definitions.test.ts`
**Tags**: @backend, @determinism

**Preconditions**:
- A populated destination and record; the clock is injected.

**Steps**:
1. Run `install status` twice; byte-compare the full payload and the text.
2. Assert the definitions group carries no timestamp of its own (only the record's `installedAt`, unchanged by a status read).
3. Run `install --dry-run` twice; byte-compare the plans.

**Expected Outcome**:
- Byte-identical status and plan across two reads; status invents no timestamp.
- Any difference fails by offset or field.

**Oracle**: The two captured payloads and plans.
**Evidence**: `bun test tests/behaviour/install-compatibility.test.ts tests/behaviour/install-status-definitions.test.ts`.

#### TC-GH415-CON-005 - The lifecycle holds no network or build client

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: NFR-3, DM-7, §13, §21
**Test Type(s)**: Unit (structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/install-composition-absence.test.ts` (extend the scan list to the definitions source module: `packages/adapters/src/git/install-source.ts` when present, otherwise its declared fallback `packages/adapters/src/git/index.ts`)
**Tags**: @backend, @structure, @security

**Preconditions**:
- The scanned file list includes every file the definitions step touches.
- The two added git reads live in the new adapters sibling `packages/adapters/src/git/install-source.ts`, which takes the delivered runner by injection and whose own text carries no spawn or `execFile` token. When the delivery keeps the reads in `packages/adapters/src/git/index.ts`, that file is the scan target instead; the sibling is preferred and is the target whenever it exists.

**Steps**:
1. Scan the install handler, the text renderer, the record/status domain, the file adapter, and the definitions source module (`packages/adapters/src/git/install-source.ts`, conditional; `packages/adapters/src/git/index.ts` fallback) for `node:http`, `node:https`, client constructors, `fetch(`, `execFile`, `spawn(`, `child_process`, `pnpm`, `npm install`, `bun build`.
2. Assert the composition block supplies no network or build client.
3. Assert the git port exposes only local reads (commit and path-scoped status) and no remote/network method.
4. Assert the source sibling takes its runner by injection and names no `execFile`-shaped default; the runner's own `packages/adapters/src/git/index.ts` is not the scan target when the sibling exists.
5. Plant a control: a temp copy containing `fetch(` and one containing `execFile` fail by name.

**Expected Outcome**:
- Zero forbidden tokens across the scanned surface; the control fails by name.
- A new module omitted from the scan is a finding (the scan list is asserted against the import graph, not just the file list).

**Oracle**: The scanner's findings and the planted controls.
**Evidence**: `bun test tests/structure/install-composition-absence.test.ts`.

#### TC-GH415-CON-006 - The record group advances only for a complete clean set

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-1, AC-22, F-5, NFR-10, DM-3, DM-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions.test.ts` (table-driven over dispositions)
**Tags**: @backend, @record, @table

**Preconditions**:
- One arm per disposition: `installed`, `unchanged`, `adopted`, `unavailable`, `revision-mismatch`, `source-dirty`, `blocked`, `failed`.

**Steps**:
1. For each arm, drive the step to that disposition and read the record group.
2. Assert a group naming the running revision for `installed`, `unchanged`, and `adopted` only.
3. Assert the previous group is byte-preserved for the other five, including `blocked` and `failed` mid-set.
4. Assert the closed vocabulary contains exactly the eight dispositions (no extra token).

**Expected Outcome**:
- Three advancing dispositions, five preserving dispositions; the vocabulary is closed.
- Any arm that advances on a non-complete set, or adds a token, fails by arm name.

**Oracle**: The record bytes per arm and the declared disposition set.
**Evidence**: `bun test tests/behaviour/install-definitions.test.ts`; the eight-arm table.

#### TC-GH415-CON-007 - A definitions condition never refuses a completed artifact install

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-11, AC-12, AC-22, F-11, DEC-4, NG-2, DM-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/install-definitions-source.test.ts`; `tests/checks/install-error-domain.test.ts`
**Tags**: @backend, @failure, @surface

**Preconditions**:
- One arm per definitions condition: `unavailable`, `revision-mismatch`, `source-dirty`, `blocked`, `failed`.

**Steps**:
1. For each arm, run `install` over a valid artifact.
2. Assert the artifact outcome is the delivered success (installed or agreed), the exit code is the delivered one, and the definitions condition appears as a loud advisory line and in the outcome member.
3. Assert no new error identity exists and the install domain is still 10 rows.
4. Assert the record keeps its previous claim (no group invented).

**Expected Outcome**:
- Every definitions condition is reported data; the artifact install is never refused; no identity/exit change.
- A refusal, a non-zero exit, or an eleventh identity fails.

**Oracle**: The exit code, the error register, and the record bytes per arm.
**Evidence**: `bun test tests/behaviour/install-definitions-source.test.ts tests/checks/install-error-domain.test.ts`.

#### TC-GH415-DOC-001 - The install guides state the one command, status, no-delete rule, and the declared one-liners

**Scenario Type**: Happy Path
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-6, AC-8, NFR-7, F-9
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/install-lifecycle-docs.test.ts` (extend `TC-INST-110`); the onboarding guide asserted by grep in the same suite
**Tags**: @docs, @install

**Preconditions**:
- The phase-7 pages (`doc/guides/local-install.md` and `doc/guides/onboarding-existing-project.md`) and the delivery-owned pages are written.

**Steps**:
1. Assert `doc/guides/local-install.md` states the one command, `install status`, the repair command, the copy-by-name/no-delete rule, and the destination root (`OPENCODE_GLOBAL_DIR`, else `<home>/.config/opencode`).
2. Assert it no longer states that the shell installer refreshes the definitions.
3. Assert the cadence is pull, build, run that artifact's `install`.
4. Assert `doc/guides/onboarding-existing-project.md` states the default branch `main-tools` and how to select the public baseline `main` with `--branch main`, and that its two documented one-liners (`:85` and `:159`) fetch `main-tools`.
5. Assert `:87`'s "installs all agent and command definitions globally" is replaced by the gated seed/one-command language: the product's `install` installs the definitions, and the shell seed runs only before a product exists.

**Expected Outcome**:
- Both guides state the one command and every declared fact; no stale two-step cadence; both onboarding one-liners fetch `main-tools`; the unconditional definitions claim is gone.
- A stale sentence, a frozen-`main` one-liner, or the unconditional claim fails by file and line.

**Oracle**: The two guides against the spec §16.1.1 rows (local install and onboarding).
**Evidence**: `bun test tests/checks/install-lifecycle-docs.test.ts`; the grep output for both files.

#### TC-GH415-DOC-002 - Every phase-7 page loses its stale phrase and carries its required one

**Scenario Type**: Manual
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-6, AC-8, AC-20, §16.1.1, DOC-004
**Test Type(s)**: Manual
**Automation Level**: Manual
**Target Layer / Location**: Inspection per the §16.1.1 table; `tests/checks/doc-conformance.test.ts` where a phrase is machine-checkable
**Tags**: @docs, @inspection

**Preconditions**:
- Phase 7 (`@doc-syncer`) is complete; the delivery-owned pages have landed.

**Steps**:
1. For each §16.1.1 page, run the stale-phrase check and require zero hits: `"the shell installers own repository artifacts"` (definitions clause only), `"belongs to #415 and is outstanding"`, the §4.1 group list without definitions, `"seven-step replace"` where it excludes the definitions step, any XDG destination statement, the agreement-run `"nothing is written"` / `"no step-7 write"`, and, on `doc/guides/onboarding-existing-project.md`, the frozen-`main` raw URL (`.../agentic-delivery-os/main/scripts/install.sh` at `:85` and `:159`) and `"installs all agent and command definitions globally"` (`:87`).
2. Verify the required phrases per row: `"the lifecycle installs the OpenCode definitions"`, `"the running build's revision"`, `"the source's path-scoped status is empty, ignored files included"`, `"source-dirty"`, `"copies by name and deletes nothing"`, `"definitions group"`, `"install status reports the definitions condition"`, `"the shell installer seeds only before a product exists"`, the two-rung destination sentence, and, on the onboarding guide, `"main-tools"`, `"--branch main selects the public baseline"`, `"the product install installs the definitions"`, and `"the shell seed runs only before a product exists"`.
3. Read the agreement-run sentence on every page that states it; require "writes only the definitions that differ and reconciles the record in place".
4. Assert `AGENTS.md`, `README.md`, and the M4 reference page were landed by delivery (they cannot land in phase 7) and state the one command and the declared default branch.
5. Run `bun test tests/checks/doc-conformance.test.ts tests/checks/forbidden-literals.test.ts` where the phrases are registered.

**Expected Outcome**:
- Zero stale phrases; every required phrase present on the page that states that surface; the delivery-owned pages landed.
- A missing phrase or a surviving stale sentence is a finding by page and line.

**Oracle**: The §16.1.1 table row by row, plus the delivered chain for machine-checked phrases.
**Evidence**: The grep outputs and a per-row checklist in the change folder.

#### TC-GH415-DOC-003 - `install` and `install status` help state the step and the report

**Scenario Type**: Happy Path
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-15, NFR-7, F-9
**Test Type(s)**: Unit (structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/install-conformance.test.ts` (`TC-INST-101`); `tests/checks/help-guide-coverage.test.ts`
**Tags**: @backend, @help, @gate

**Preconditions**:
- The static help inventory is updated.

**Steps**:
1. Assert `install --help` states that the definitions are installed as part of the install, with the destination fact.
2. Assert `install status --help` states the definitions condition and the remedy.
3. Assert no new flag or usage line appears.
4. Run `bun run scripts/checks/help-guide-coverage.ts` and assert green, with the M4 reference page resolving.

**Expected Outcome**:
- Both entries describe the new behaviour in text only; the coverage gate is green.
- A missing statement, or a new usage line, fails by entry.

**Oracle**: The static inventory and the coverage gate.
**Evidence**: `bun test tests/structure/install-conformance.test.ts tests/checks/help-guide-coverage.test.ts` plus the gate run.

#### TC-GH415-DOC-004 - The ownership-split statement moves to the lifecycle

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-20, §16.1, TDR-0084, DEC-11
**Test Type(s)**: Unit (structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/install-ownership-split.test.ts` (`TC-INST-093` extended)
**Tags**: @backend, @structure, @ownership

**Preconditions**:
- The docs and the scripts are reconciled.

**Steps**:
1. Assert the structure test's declared ownership statement reads "the lifecycle owns the installed definitions; the shell installer seeds them only before a product exists".
2. Assert `scripts/install.sh` names `install` as the update path and does not claim ownership of the installed set; assert `scripts/uninstall.sh` still reports a managed install without removing the binary, slot, record, or brand roots.
3. Assert the negative controls fail by name: a hardcoded record path, a composed brand path, and a missing managed-install reporting arm.
4. Assert `feature-doc-distribution-marker.md` carries the reconciled clause (DOC-002's row covers the phrase; this step asserts the structure test's input).

**Expected Outcome**:
- One owner per artifact class, stated once; the scanner is green; the three negative controls fail by name.
- A surviving "shell installers own the definitions" statement fails.

**Oracle**: The structure test's declared statement and the two script texts.
**Evidence**: `bun test tests/structure/install-ownership-split.test.ts`.

#### TC-GH415-GATE-001 - One minor changeset for the five fixed packages precedes the first gate

**Scenario Type**: Happy Path
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-20, §16.2, A-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/changeset-precheck.ts`; `tests/checks/changeset-precheck.test.ts`; `tests/structure/changeset-additivity.test.ts`
**Tags**: @gate, @release

**Preconditions**:
- The changeset file exists before the first `pnpm check`.

**Steps**:
1. Run `bun run scripts/checks/changeset-precheck.ts`; assert exit 0 (`satisfied`).
2. Assert exactly one added changeset names `@delivery-os/core`, `@delivery-os/adapters`, `@delivery-os/cli`, `@delivery-os/mcp`, `@delivery-os/opencode`, with `@delivery-os/testkit` absent and a non-empty body.
3. Assert all five are at `minor`; a `patch` fails `changeset.bump.not-minor`.
4. Assert the changeset body states the declared release notes: definitions installed by `install`, status report and remedy, no-delete, `source-dirty`, the default-branch change, the uninstall boundary, and the foreign-content seed withholding.

**Expected Outcome**:
- `satisfied`; one changeset; five packages at `minor`; the body carries the declared behaviour changes.
- A missing or `patch` changeset fails by name.

**Oracle**: The pre-check verdict, the additivity invariant, and the changeset content.
**Evidence**: `bun run scripts/checks/changeset-precheck.ts` + `bun test tests/checks/changeset-precheck.test.ts tests/structure/changeset-additivity.test.ts`; the file content.

#### TC-GH415-GATE-002 - The aggregate battery is green with recorded evidence

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-20, RSK-10, RSK-11
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `pnpm check`; recorded in the change folder
**Tags**: @gate

**Preconditions**:
- All preceding cases implemented; one changeset present.

**Steps**:
1. Run the whole battery once at the quality gate with `TMPDIR=$PWD/tmp/tmpdir pnpm check`.
2. Record the duration table and the exit code.
3. Assert the new suites appear in the battery (they are discovered under `tests/behaviour`/`tests/checks`/`tests/structure`) and that the pinned shape suites (`install-record`, `install-conformance`, `install-error-domain`, `install-lifecycle-*`, `doc-conformance`, `forbidden-literals`) are green after their documented updates, not bypassed.
4. Assert no `continue-on-error`, `|| true`, or skipped suite was used to reach green.

**Expected Outcome**:
- `pnpm check` exit 0 with the duration table recorded; every updated pin green by the documented update.
- A bypass, a skipped suite, or a red battery fails.

**Oracle**: The aggregate exit code and the battery table.
**Evidence**: The captured table and exit code in §10 and the change folder.

#### TC-GH415-GATE-003 - The CI job set and the commit-range gate stay green

**Scenario Type**: Happy Path
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-20, RSK-11
**Test Type(s)**: Integration
**Automation Level**: Semi-automated
**Target Layer / Location**: `.github/workflows/ci.yml`; `./scripts/lint-commit-range.sh --base origin/main-tools`
**Tags**: @ci, @gate

**Preconditions**:
- The delivery branch is pushed; the CI run exists.

**Steps**:
1. Assert the CI job set is unchanged (no new job) and every job is green.
2. Run `./scripts/lint-commit-range.sh --base origin/main-tools`; record `PASS`, `FAIL`, `SKIP`, or `ERROR`.
3. On `FAIL`, remedy in the named mode and re-run; never record an `ERROR` as a pass.
4. Assert the merge kept both sides of the shared CLI registry when #435's entries are present (the install entries gained text only).

**Expected Outcome**:
- CI green with the same job set; the commit-range verdict recorded; the registry merge resolves keeping both.
- A red job, a new job, or an unrecorded gate verdict fails.

**Oracle**: The CI run and the gate script's verdict.
**Evidence**: The green run link and the verdict line.

## 6. Environments and Test Data

### 6.1 Environments

| Environment | Used by | Notes |
|---|---|---|
| Local checkout (`feat/GH-415/one-command-install-and-definitions`, based on `main-tools` after #418) | All cases | Bun + pnpm as pinned; no network in any gate |
| Scratch roots under `tmp/tmpdir/` | Every TypeScript case | The existing `createInstallScratch` already places roots under the repo-local `tmp/tmpdir/` |
| Bash scratch (`mktemp -d`, `EXIT` trap) | All `scripts/.tests/test-*.sh` cases | Isolated `HOME`, `OPENCODE_GLOBAL_DIR`, `CLAUDE_GLOBAL_DIR`, `ADOS_HOME`, `ADOS_REPO_DIR` |
| CI (`ubuntu-latest`) | All automated suites; the shell suite | Carries no compiled artifact beyond the fixture build; no network |
| Reference host | None required | No case invokes the harness; the file layout is the contract |

### 6.2 Scratch Space and Isolation

- Every TypeScript case uses the delivered `createInstallScratch`/`createFixtureCheckouts` helpers under `tmp/tmpdir/` and disposes in `finally`. No case touches the operator's real `~/.config/opencode`, `~/.claude`, `~/.jaiship`, or `~/.ados`.
- Shell cases set `HOME`, `OPENCODE_GLOBAL_DIR`, `CLAUDE_GLOBAL_DIR`, `ADOS_HOME`, and `ADOS_REPO_DIR` into the `mktemp -d` root and trap removal. A stub `git`, `bun`, and artifact live on a prepended `PATH`; no real clone, network, or build runs.
- The shell delegation and seed arms never install a real artifact: the stub artifact writes a marker when its `install` runs, so delegation is observable without a 120 s build. The one real build runs once in `TC-GH415-LIFE-005`.
- Gate evidence is captured with `TMPDIR=$PWD/tmp/tmpdir`; the whole battery runs once at the quality gate (testing-strategy "Battery reporting and affected selection"); only affected suites run while iterating.

### 6.3 Fixtures (spec Appendix D plus three declared additions)

| Fixture | Shape | Proves |
|---|---|---|
| F1 One-command install | Scratch home, scratch harness destination, artifact built from a scratch checkout | TC-GH415-DEF-001, TC-GH415-LIFE-005 |
| F2 Older set | Record group at an older commit, destination set at that commit | TC-GH415-STA-002, TC-GH415-DEF-003 |
| F3 Idempotent second run | F1 run twice | TC-GH415-DEF-009, TC-GH415-DEF-006 |
| F4 Non-product sentinel | One non-product `agents/*.md`, one `commands/*.md`, a symlink and a directory at product names | TC-GH415-DEST-001, TC-GH415-DEST-002, TC-GH415-DEST-003, TC-GH415-DEF-012 |
| F5 Moved checkout | Artifact built at X, checkout at Y | TC-GH415-SRC-001 |
| F6 Dirty source | Checkout at X with one modified tracked and one untracked definition | TC-GH415-SRC-003 |
| F7 Clean-then-rerun (revert arm) | F6 with the edits reverted at X; the same artifact installs X's set | TC-GH415-SRC-005 |
| F7b Commit arm | F6 with the edits committed as Y: the same artifact reports `revision-mismatch`, then a rebuilt artifact at Y installs Y's set | TC-GH415-SRC-005 |
| F8 No checkout / unreadable read | Artifact copied to a scratch directory with no git metadata; and a resolvable candidate whose git read is absent or errors | TC-GH415-SRC-002 |
| F9 Seeded set | Destination set at X and no record group | TC-GH415-DEF-004, TC-GH415-LIFE-006 |
| F10 Edited set | Destination set at X with one file edited | TC-GH415-STA-003, TC-GH415-DEF-011 |
| F11 Shell branches | Mock checkout with/without an equal artifact, with/without a managed install, an unresolvable probe, and foreign content | TC-GH415-SHELL-005..009 |
| F12 Destination equality | Scratch home with the override unset and set; the three resolved roots | TC-GH415-DEST-005, TC-GH415-DEST-006 |
| F13 Rollback | An install, then a rollback | TC-GH415-LIFE-002 |
| F14 Uninstaller durability | Shell uninstall then install again | TC-GH415-LIFE-004 |
| F15 Record pair (addition) | A base-field-set record without the group and a newer record with it | TC-GH415-CON-003, TC-GH415-STA-004 |
| F16 Source tree (addition) | 25 agent and 20 command `*.md` files under a scratch checkout, with a controllable git status and commit | TC-GH415-DEF-001..014, TC-GH415-SRC-001..006 |
| F17 Port spies (addition) | An instrumented `InstallFilePort` and an `InstallGitRead` fake recording every call, path, and target | TC-GH415-DEST-002, TC-GH415-DEST-007, TC-GH415-DEF-010, TC-GH415-SRC-006, TC-GH415-CON-005 |

Fixture file names (new): `tests/fixtures/install/definitions/source.ts`, `destination.ts`, `record.ts`, `git.ts`, `spies.ts`. Existing helpers (`home.ts`, `checkouts.ts`, `destinations.ts`, `records.ts`, `faults.ts`) are extended, not replaced.

### 6.4 Expected Output Bounds

| Case | Bound | How recorded |
|---|---|---|
| TC-GH415-SRC-006 / TC-GH415-CON-005 (definitions step cost) | ≤ 1 s for 45 files (NFR-3) | Timed run; recorded in §10 and the change folder; no CI assertion (a host-timing assertion would flake) |
| TC-GH415-STA-006 (status cost) | ≤ 2 s (NFR-4) | Timed run; recorded |
| TC-GH415-LIFE-005 (real artifact) | The delivered e2e budget (120 s process timeout) | Recorded |
| Port-call counts | One `list` per source directory, one `digest` per compared file, one commit read, one status read | Asserted in the suite (deterministic), not timed |

## 7. Automation Plan and Implementation Mapping

| TC | Test file to create or update | Command | Status |
|---|---|---|---|
| TC-GH415-DEF-001..014 | `tests/behaviour/install-definitions.test.ts` (new); fixtures `tests/fixtures/install/definitions/{source,destination,spies}.ts` (new) | `bun test tests/behaviour/install-definitions.test.ts` | To Implement |
| TC-GH415-SRC-001..006 | `tests/behaviour/install-definitions-source.test.ts` (new); fixture `.../git.ts` (new) | `bun test tests/behaviour/install-definitions-source.test.ts` | To Implement |
| TC-GH415-STA-001..006 | `tests/behaviour/install-status-definitions.test.ts` (new); fixture `.../record.ts` (new) | `bun test tests/behaviour/install-status-definitions.test.ts` | To Implement |
| TC-GH415-DEST-001..004, TC-GH415-DEST-007 | `tests/behaviour/install-definitions-destination.test.ts` (new); fixtures `.../destination.ts` and `.../spies.ts` | `bun test tests/behaviour/install-definitions-destination.test.ts` | To Implement |
| TC-GH415-DEST-005..006 | `tests/checks/install-destination-equality.test.ts` (new); `scripts/.tests/{test-install,test-uninstall}.sh` (extend) | `bun test tests/checks/install-destination-equality.test.ts` + the two bash suites | To Implement |
| TC-GH415-SHELL-001..011 | `scripts/.tests/test-install.sh` (extend); `tests/checks/install-launcher-installer.test.ts` (extend) | `bash scripts/.tests/test-install.sh` | Existing – Update |
| TC-GH415-LIFE-001 | `tests/checks/install-lifecycle-dryrun.test.ts` (extend `TC-INST-060`) | `bun test tests/checks/install-lifecycle-dryrun.test.ts` | Existing – Update |
| TC-GH415-LIFE-002 | `tests/behaviour/install-definitions.test.ts` + `tests/behaviour/install-replace.test.ts` (extend the rollback arm) | `bun test tests/behaviour/install-definitions.test.ts tests/behaviour/install-replace.test.ts` | Existing – Update |
| TC-GH415-LIFE-003 | `tests/checks/install-lifecycle-removal.test.ts` (extend) | `bun test tests/checks/install-lifecycle-removal.test.ts` | Existing – Update |
| TC-GH415-LIFE-004 | `scripts/.tests/test-uninstall.sh` (extend the by-name arm) + `tests/checks/install-lifecycle-removal.test.ts` | `bash scripts/.tests/test-uninstall.sh` + the suite | Existing – Update |
| TC-GH415-LIFE-005 | `tests/checks/install-lifecycle-e2e.test.ts` (extend `TC-INST-020`) | `bun test tests/checks/install-lifecycle-e2e.test.ts` | Existing – Update |
| TC-GH415-LIFE-006 | `tests/behaviour/install-definitions.test.ts` | `bun test tests/behaviour/install-definitions.test.ts` | To Implement |
| TC-GH415-CON-001 | `tests/structure/install-conformance.test.ts`, `tests/checks/install-error-domain.test.ts` (extend) | `bun test tests/structure/install-conformance.test.ts tests/checks/install-error-domain.test.ts` | Existing – Update |
| TC-GH415-CON-002 | `tests/behaviour/install-status-definitions.test.ts`; any text golden | `bun test tests/behaviour/install-status-definitions.test.ts` | To Implement |
| TC-GH415-CON-003 | `tests/behaviour/install-record.test.ts` (extend); fixture `.../record.ts` | `bun test tests/behaviour/install-record.test.ts` | Existing – Update |
| TC-GH415-CON-004 | `tests/behaviour/install-compatibility.test.ts` (extend `TC-INST-046`) + status suite | `bun test tests/behaviour/install-compatibility.test.ts tests/behaviour/install-status-definitions.test.ts` | Existing – Update |
| TC-GH415-CON-005 | `tests/structure/install-composition-absence.test.ts` (extend the scan list) | `bun test tests/structure/install-composition-absence.test.ts` | Existing – Update |
| TC-GH415-CON-006 | `tests/behaviour/install-definitions.test.ts` | `bun test tests/behaviour/install-definitions.test.ts` | To Implement |
| TC-GH415-CON-007 | `tests/behaviour/install-definitions-source.test.ts`; `tests/checks/install-error-domain.test.ts` | `bun test tests/behaviour/install-definitions-source.test.ts tests/checks/install-error-domain.test.ts` | Existing – Update |
| TC-GH415-DOC-001 | `tests/checks/install-lifecycle-docs.test.ts` (extend `TC-INST-110`, including the onboarding-guide greps) | `bun test tests/checks/install-lifecycle-docs.test.ts` | Existing – Update |
| TC-GH415-DOC-002 | none (inspection) + `tests/checks/doc-conformance.test.ts` where registered | see TC-GH415-DOC-002 | Manual Only |
| TC-GH415-DOC-003 | `tests/structure/install-conformance.test.ts` (extend `TC-INST-101`); `tests/checks/help-guide-coverage.test.ts` | `bun test tests/structure/install-conformance.test.ts tests/checks/help-guide-coverage.test.ts` | Existing – Update |
| TC-GH415-DOC-004 | `tests/structure/install-ownership-split.test.ts` (extend `TC-INST-093`) | `bun test tests/structure/install-ownership-split.test.ts` | Existing – Update |
| TC-GH415-GATE-001 | one new `.changeset/*.md`; existing pre-check and additivity suites | `bun run scripts/checks/changeset-precheck.ts` + `bun test tests/checks/changeset-precheck.test.ts tests/structure/changeset-additivity.test.ts` | Existing – Update |
| TC-GH415-GATE-002 | none (aggregate) | `TMPDIR=$PWD/tmp/tmpdir pnpm check` | Existing – No Change |
| TC-GH415-GATE-003 | `.github/workflows/ci.yml` (unchanged job set); `./scripts/lint-commit-range.sh` | CI run + the gate script | Semi-automated |

Additional updates this plan expects but does not own as a case (they are forced by the new record/status member and must be green before TC-GH415-GATE-002): `tests/fixtures/pins/**` if a status payload shape is pinned, `tests/behaviour/install-family-surface.test.ts` (help text), and any `tests/golden/` text golden for the install renderer. Each is a documented update, never a bypass (spec §18).

### 7.1 Negative and Mutation Control Register

Every new guard has a control that fails by name, not by count:

| Guard / property | Control | Expected failure text |
|---|---|---|
| Source acceptance | TC-GH415-SRC-001 (moved checkout), TC-GH415-SRC-003/004 (every dirty form), TC-GH415-SRC-006 (no source) | the disposition (`revision-mismatch` / `source-dirty` / `unavailable`) and the named revisions or paths |
| Copy rule | TC-GH415-DEST-002 (operation on a non-product path), TC-GH415-DEST-003 (followed symlink/replaced directory), TC-GH415-DEF-012 (pruned name) | the offending path/name |
| Record advancement | TC-GH415-CON-006 (eight-arm table), TC-GH415-DEF-010 (fault mid-set) | the arm's disposition and the record bytes |
| Status conditions | TC-GH415-STA-002/003/004/005 (each condition), TC-GH415-STA-006 (a write/call in status) | the condition and the differing line |
| Destination equality | TC-GH415-DEST-005/006 (one surface resolving another root) | the surface name and the two roots |
| Shell delegation | TC-GH415-SHELL-005 (nine-character `--short`; mismatched token; `-dirty`) | the delegation verdict and the marker |
| Seed gate | TC-GH415-SHELL-007 (managed), TC-GH415-SHELL-008 (unresolvable), TC-GH415-SHELL-009 (foreign content) | `install` named / "could not determine" / the untouched path |
| Composition absence | TC-GH415-CON-005 (planted `fetch(` and `execFile`) | the file and token |
| Surface stability | TC-GH415-CON-001 (a new family/identity/flag) | the new name |
| Ownership statement | TC-GH415-DOC-004 (a surviving "shell installers own" clause) | the statement and the file |

### 7.2 Not Covered in CI

| Case | Why not in CI | Where it runs instead |
|---|---|---|
| TC-GH415-DOC-002 | A phrase-table inspection over prose; a permanent pin would need a register that does not exist for every phrase | Recorded grep outputs and a per-row checklist in the change folder |
| TC-GH415-DOC-001 (the prose half) | The suite asserts the machine-checkable facts; the cadence sentences and both guides' one-liners are read | Suite + inspection |
| TC-GH415-GATE-003 (CI half) | The CI verdict is the CI run | CI, post-merge evidence |
| Timing bounds | A host-timing assertion flakes on a loaded runner | Recorded evidence in §10, reviewed at the quality gate |

## 8. Risks, Assumptions, and Open Questions

### 8.1 Testing Risks

| Risk | Effect on this plan | Mitigation |
|---|---|---|
| The port spies prove the port's behaviour, not the OS's file operations | A write outside the port would be invisible | Byte and `mtimeNs` snapshots of the whole destination and the Claude tree complement the operation log (TC-GH415-DEST-001, TC-GH415-DEST-004, TC-GH415-STA-006) |
| A hardcoded 25/20 count ages as the inventory grows | The suite fails for a correct future inventory change | Names are derived from the source and compared; the 25/20 assertion is scoped to this commit with a non-vacuity floor, per testing-strategy §"Invariant-test authoring" |
| The shell suite's stub artifact diverges from the real build token | A delegation arm passes that the real artifact would fail | TC-GH415-LIFE-005 runs the real artifact once; the stub's token shape is asserted to match the delivered `--version` format |
| A fixture checkout's git behaviour depends on the host's git config | A dirty-source arm could pass or fail for the wrong reason | The fixture sets `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_SYSTEM=/dev/null`, as `createFixtureCheckouts` already does; the `--short` length is stubbed, never host-read |
| The phase-7 phrase table is large and prose drifts | A stale phrase survives | TC-GH415-DOC-002 is a per-row checklist with captured greps, not a reading |
| The battery is long | Feedback is slow while iterating | Only affected suites while working; one full run at the gate (TC-GH415-GATE-002) |

### 8.2 Assumptions

- The definitions inventory at this commit is 25 agents and 20 commands (A-2, GH-418); the step derives names from the source, so a later inventory change needs no code change.
- The install record's reader is field-tolerant and reconstructs only declared fields (A-6, `install-record.ts`); the group is additive and optional.
- `OPENCODE_GLOBAL_DIR` remains the single delivered override, shared with the shell seed and the shell removal (A-4, DEC-13); no `XDG_CONFIG_HOME` rung is taken.
- The documented flow builds and installs from a clean checkout (A-3); a dirty source is the declared `source-dirty` limit, not a supported input.
- The delivered install file port (`copyStaged`, `digest`, `rename`, `list`, `mkdirp`) covers the step without new I/O seams; the two added git reads are local.
- The five fixed packages take one `minor` changeset together (A-7).
- `git rev-parse HEAD` (full 40 characters) and a path-scoped `git status --porcelain --ignored` over the two source directories are the only git invocations the step adds; no remote read.
- The shell suite can stub `git`, `bun`, and the artifact on `PATH`, so no real clone or build runs in the bash tests.

### 8.3 Open Questions

| ID | Item | Status / default |
|---|---|---|
| TQ-1 | The spec names "one optional additive group" and "the definitions group" but does not fix the literal record/status member key. The record group's literal name is `definitions` in this plan (DM-3/DM-4); the delivery plan fixes the exact key and field names. | Assumed `definitions`; if the plan chooses another literal, the assertions follow the plan and the ACs are unchanged. Not blocking. |
| TQ-2 | "No entry outside the 45 names is opened for writing" is proven at the injected `InstallFilePort` seam plus byte/`mtimeNs` snapshots. A host-level audit (`strace`, inotify) is not used. | Declared coverage boundary; the port is the composition's declared I/O edge and the snapshots cross-check it. |
| TQ-3 | AC-19's "independent of the host's `--short` length" must not depend on the test host's git configuration. | Resolved by the plan: a stub `git` returns a nine-character `--short` and the full 40-character `HEAD`; the suite asserts both arms (TC-GH415-SHELL-005). |
| TQ-4 | The exact text of the printed remedy lines is prose. The suites assert the **named command** and the **distinguishable remedy class**, not a byte-exact sentence. The remedy line is on the **install run's** `source-dirty` line, never on `install status` (status cannot observe a run-time source condition). The spec fixes the distinction: `unavailable` = the bootstrap path; `revision-mismatch` = rebuild; `source-dirty` = **revert and re-run the same artifact** (installs X's set), **or commit as Y, rebuild at Y, and run the new build's `install`** (installs Y's set) — a same-artifact re-run after a commit correctly reports `revision-mismatch`. | Resolved by asserting the command token and the class, so a wording improvement does not fail the suite; the two-arm distinction is asserted by `TC-GH415-SRC-005`. |
| TQ-5 | The dry-run plan's "source revision" when the source is `unavailable` or `source-dirty`. The plan prints the would-be disposition and the revision when one is resolved; when none resolved it prints the disposition and the reason. | Assumed; TC-GH415-LIFE-001 asserts the fields that exist per arm, not a revision that cannot exist. |
| TQ-6 | The record's `installedAt` value comes from the injected clock; the status read must not invent one. | Resolved by TC-GH415-DEF-001 asserting the install clock and TC-GH415-CON-004 asserting status adds no timestamp. |

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.0 | 2026-12-03 | test-plan-writer | Initial plan against spec v1.4: 22/22 AC coverage across 64 cases in nine families (since re-prefixed to `TC-GH415-<FAMILY>-NNN` in 1.1); Appendix D fixtures F1..F14 plus the record pair, source tree, and port spies; the ticket's four ACs and five required behaviours traced in §3.4; RSK-1..RSK-14 mapped in §3.5; the two added git reads and the composition-absence guard named; the shell token-prefix comparison made hermetic on a host whose `--short` is nine characters; delivery-order dependencies and the gate-evidence convention recorded. |
| 1.1 | 2026-12-03 | test-plan-writer | DoR iteration-1 remediation against spec v1.6, eight findings. (1) Every case re-prefixed to `TC-GH415-<FAMILY>-NNN` across the index, details, all maps, fixtures, §10 and the §3 claim; the change-unique grep (`grep -rn 'TC-GH415-' tests/ scripts/.tests/ tests/conformance/` = 0 matches) replaces the false "no file" claim. (2) `TC-GH415-SRC-005` split into a revert arm (X, same artifact) and a commit arm (same artifact reports `revision-mismatch` X→Y; a rebuilt artifact at Y installs Y's set), aligned to AC-22 v1.6. (3) `doc/guides/onboarding-existing-project.md` added to the references, `TC-GH415-DOC-001` (`:85`/`:159` one-liners, `:87` claim), `TC-GH415-DOC-002` (phase-7 phrase rows), and `TC-GH415-SHELL-004` (both documented one-liners allowed). (4) `TC-GH415-DEF-007` mapped under NFR-10's §3.3 row (inside the DoD union; "no AC" removed). (5) `TC-GH415-SRC-006` read bound is at most once each per run. (6) `TC-GH415-SRC-002` gains the unperformable-read arm (`unavailable`, cause `git-unreadable`) and its status step now requires the destination's true condition (one of the five), never `unavailable`. (7) `TC-GH415-CON-005` scans `packages/adapters/src/git/install-source.ts` (conditional `index.ts` fallback), not the runner module. (8) AC-1/AC-4/F-1 rows aligned with the index; AC-8/AC-12/AC-22 wording updated to v1.6. Total remains 64 cases, 22/22 ACs. |
| 1.2 | 2026-12-03 | test-plan-writer | DoR iteration-2 remediation. (1) TQ-4 now states the two-arm `source-dirty` remedy (revert then re-run the same artifact installs X's set; commit as Y, rebuild at Y and run the new build's `install` installs Y's set; a same-artifact re-run after a commit reports `revision-mismatch`) and that the remedy line belongs to the install run, never `install status`. (2) AC-12 row corrected: `unavailable` is carried in the install outcome and its text, and the record keeps its previous claim (byte-identical; `TC-GH415-CON-006` added). (3) AC-6's guide half extended: `TC-GH415-DOC-001` and `TC-GH415-DOC-002` now require `doc/guides/onboarding-existing-project.md` to state `main-tools` and the `--branch main`/`ADOS_BRANCH` selectors; `TC-GH415-SHELL-004` covers both selectors. (4) The §3.1 AC rows and the F roll-up are now generated from the per-case AC and F memberships, removing the re-prefix residues; `TC-GH415-DEF-013` no longer claims F-1. Counts unchanged: 64 unique cases, 22/22 ACs. |
| 1.3 | 2026-12-03 | test-plan-writer | DoR iteration-3 correction. `TC-GH415-SHELL-004` step 3, `TC-GH415-DOC-001` step 4 and `TC-GH415-DOC-002` step 2 now use `--branch main` (the spec's phrase-row wording) to select the public baseline, with the default remaining `main-tools`; `ADOS_BRANCH` is no longer asserted on the two documents. Counts unchanged: 64 unique cases, 22/22 ACs. |

## 10. Test Execution Log

Populated during delivery. One row per case; `Result` is `Pass`, `Fail`, `Skip`, or `Not run`, with the command and a one-line note.

| TC ID | Run Date | Result | Notes |
|---|---|---|---|
| TC-GH415-DEF-001..014 | 2026-12-03 | Pass | `bun test tests/behaviour/install-definitions.test.ts` — 16 cases over the step, the record group, the refusal arms, the failed write, the retained stale name, the boundary, the agreement repair/adoption, and the eight-disposition table; 16 pass / 0 fail. |
| TC-GH415-SRC-001..006 | 2026-12-03 | Pass | `bun test tests/behaviour/install-definitions-source.test.ts` — the moved checkout, the two `unavailable` causes, the real dirty-source and seven-form arms, the revert and commit arms, the recorded fallback with read counts, DEF-014, and CON-007's disposition arms; 19 pass / 0 fail. |
| TC-GH415-STA-001..006 | 2026-12-03 | Pass | `bun test tests/behaviour/install-status-definitions.test.ts` — the five conditions, both revisions and the remedy, the additive payload, the byte-identical pair, the read-only posture, DEF-011's status step, and the post-`source-dirty` truth; 12 pass / 0 fail. |
| TC-GH415-DEST-001..007 | 2026-12-03 | Pass | `bun test tests/behaviour/install-definitions-destination.test.ts tests/checks/install-destination-equality.test.ts` — the sentinels, the operation log, the blocked names, the Claude tree, the write confinement, and the three-root equality with and without the override; 9 pass / 0 fail. |
| TC-GH415-SHELL-001..011 | 2026-12-03 | Pass (script arms) | `bash scripts/.tests/test-install.sh` — the branch default/reporting/selector, the single declaration, the help statements, the five delegation arms, the seed arms, the unresolvable probe, the foreign content, the harness scope, and the no-delete seed; 79 cases, 78 pass and 1 fail: the only red arm is TC-GH415-SHELL-004's onboarding-guide document arm, the declared transient until the lifecycle's documentation reconciliation. |
| TC-GH415-LIFE-001..006 | 2026-12-03 | Pass | `bun test tests/checks/install-lifecycle-dryrun.test.ts tests/checks/install-lifecycle-e2e.test.ts tests/checks/install-lifecycle-removal.test.ts tests/behaviour/install-replace.test.ts` — the definitions dry-run arms, the real artifact installing both classes, the removal boundary and the re-creation arm, and the rollback arm; all pass (the e2e real build ran once, 2.9 s bundle). |
| TC-GH415-CON-001..007 | 2026-12-03 | Pass | `bun test tests/structure/install-conformance.test.ts tests/checks/install-error-domain.test.ts tests/structure/install-composition-absence.test.ts tests/behaviour/install-compatibility.test.ts tests/behaviour/install-record.test.ts` — 34 families, 10 identities, the sibling scan, the additive payloads, the record pair and the rollup digest, and the eight-arm advancement table; all pass. |
| TC-GH415-DOC-001..004 | 2026-12-03 | Partial (declared) | `bun test tests/checks/install-lifecycle-docs.test.ts` — the local-install arm is green; TC-GH415-DOC-001's onboarding arm is the declared transient (red until the reconciliation). DOC-002 is the manual per-row inspection at the gate; DOC-003 and DOC-004 are green in the structure suites. |
| TC-GH415-GATE-001..003 | 2026-12-03 | Partially run | TC-GH415-GATE-001 green (`scripts/checks/changeset-precheck.ts` satisfied; additivity suite green). TC-GH415-GATE-002 and GATE-003 run at lifecycle phase 9 and 11, to no plan phase. |
| TC-GH415-SHELL-012, TC-GH415-SHELL-013, TC-GH415-SHELL-014 | 2026-12-03 | Pass | `bash scripts/.tests/test-install.sh` — a managed install with `--tool claude` and `--tool all` writes the Claude directory and withholds the OpenCode seed (SHELL-012); a delegated equal artifact with `--tool claude` writes the Claude directory, runs no artifact `install` and writes no OpenCode destination, while `--tool all` runs it (SHELL-013); the help states the true `--tool` contract (SHELL-014); 82 cases, 82 pass / 0 fail. |
| TC-GH415-SHELL-012, TC-GH415-SHELL-013 (Bun arms) | 2026-12-03 | Pass | `bun test tests/checks/install-launcher-installer.test.ts` — the same two arms against the real script with a managed or delegated fixture, 25 pass / 0 fail. `bun test tests/structure/install-launcher.test.ts` — the structural scan: the Claude projection is reached before both arms and only the OpenCode seed is gated, with a planted control, 11 pass / 0 fail. |
| TC-GH415-LIFE-007 | 2026-12-03 | Pass | `bun test tests/checks/install-lifecycle-dryrun.test.ts` — the revision-mismatch plan reads `definitions source: at <actual>, running <expected>`, never `none resolved`, with a zero-write snapshot; 11 pass / 0 fail. |
| TC-GH415-DEF-015 | 2026-12-03 | Pass | `bun test tests/behaviour/install-definitions.test.ts` — the outcome line carries the `destination outside home` note and the additive member for an outside override, and neither for the home default; 17 pass / 0 fail. `bun test tests/behaviour/install-status-definitions.test.ts` — the status group carries the same member and note; 14 pass / 0 fail. |
| TC-GH415-STA-007 | 2026-12-03 | Pass | `bun test tests/behaviour/install-status-definitions.test.ts` — with a readable group the status read performs zero destination directory listings (`current`), without one both directories are listed (`unknown`), and the five conditions are unchanged; 14 pass / 0 fail. |
