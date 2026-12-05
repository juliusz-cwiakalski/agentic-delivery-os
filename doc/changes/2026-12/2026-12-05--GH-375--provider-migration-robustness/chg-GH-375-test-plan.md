---
id: chg-GH-375-test-plan
status: Updated
version: 1.8
created: 2026-12-05
last_updated: 2026-12-05
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os provider policy: the one-time legacy provider migration's per-source verdict, explicit profile selection, and declared read bounds"
labels: [provider, migration, cli, robustness, selection, bounds, security, m4]
version_impact: minor
summary: "Prove the GH-375 per-source migration verdict as comparisons a suite runs: each selected source is read once and appears exactly once in `sources[]` as `read`, `absent`, or `skipped` with a closed reason and, for a grammar reason, its line, and never with content; a mixed directory maps every static file beside a dynamic one and exits 1 with the proposal and report as data, a clean directory exits 0, and a run whose selected sources map no name refuses `provider.migrate.refused (no-mappable-source)`, names every skipped source and, in the all-unmapped arm, every admitted source with each of its unmapped names, emits no proposal and writes nothing; a recognised mapping-table flag name whose literal is not one of its accepted literals stays admitted and is disclosed `unmapped` by name, never refused at the mapping stage; `--file` is a repeatable bare-`.sh` basename, sorted and deduplicated, that never lists the directory and never selects the hook, and a value with a separator, with `..`, absolute or not `.sh` is refused as `input.value.rejected` before any filesystem operation; the byte cap is 262,144 with 2,000 lines and 64 sources unchanged, an over-cap source is skipped naming the bound and is never truncated, the shipped hook's 75,217-byte / 1,672-line shape is skipped `shell-construct` at its first offending line rather than for size, and no bound flag exists; parsing stays static, so a command-substitution canary file is never created, a `source` target is never read, and the reader, parser and command carry no child-process, shell, `eval` or `Function` reference; the name-first credential firewall covers the skip entry and the written header; `--write` on a partial verdict creates the document with the skipped header and exits 1, stays create-only, and creates no directory on a refusal; the human diagnostic stream and the `--json` report carry the same facts; a name declared by two admitted sources is carried once from the first in selection order; the operator guides carry the pinned conversion and proof procedure; determinism holds across three repeats, two compositions and reordered or repeated flags; and the delivered clean-run mapping, refusal identity row and reason meanings are unchanged apart from the recorded per-source report shape and the ninth reason."
links:
  change_spec: ./chg-GH-375-spec.md
  implementation_plan: ./chg-GH-375-plan.yaml   # phase-4 artifact; not present when this plan was written
  testing_strategy: ../../../../.ai/rules/testing-strategy.md
---

# Test Plan - M4-S17: Provider migration robustness — real legacy inputs (M4)

## 1. Scope and Objectives

The change moves the unit of refusal from the **run** to the **source**, and that single move creates four ways to be silently wrong. A skip can be dropped from the verdict, so a run reads as clean while a file was never accounted for. A partial verdict can exit 0, so a broken policy is committed as if it were complete. A `--file` value can become a path, so selection widens the read set outside the declared directory. And a raised byte cap can turn a refusal for size into a parse of a program. Every case below is framed as a comparison that fails by name against one of those four, plus two invariants this change must not trade away: nothing is executed on the skip path, and no credential value reaches the new skip surface.

The oracles are therefore structural rather than prose. The verdict is judged as a set of `sources[]` rows (exactly one per selected present source plus absent-kind rows, disjoint and counted), the exit as a projection class rather than a digit, the bound as an exact edge in bytes, lines and source count, the skip entry as a closed `{kind, path, state, reason, line?}` shape with no content, and the guides as phrases a conformance check requires by name. A control accompanies each oracle so a mutation cannot pass vacuously: the skipped file removed (static mapping unchanged), the same construct line replaced by a static assignment (reason is the construct, not the size), the same text run by a real shell (the canary is *creatable*, so its absence means "not executed"), a planted canary (the credential scanner fires), a planted capability (the structure scan fires), and the delivered golden (the clean-run mapping is unchanged).

This is a verification map, not an execution claim: nothing here was run against a new implementation at authoring time, and phase ownership belongs to `chg-GH-375-plan.yaml`, authored in phase 4 after this plan. All **18** acceptance criteria in spec §17 (v1.5) are owned by at least one named case, and every case names at least one criterion: no TODO row, no orphan. The delivered cases whose expectations genuinely change are named in §3.5 and re-pinned there rather than silently rewritten; the delivered evidence artifact and TDR-0061 are controls that must not move.

### 1.1 In Scope

- Per-source isolation: exactly one `sources[]` row per selected present source, an admitted source's recognised names mapped and its unrecognised names disclosed `unmapped`, a recognised mapping-table flag name whose literal is not one of its accepted literals disclosed `unmapped` by name and never refused, a skipped source carrying a closed reason and, where the grammar located the construct, its line, and never content, and a name declared twice carried once from the first source in selection order (F-1; `AC-F1-1`, `AC-F1-2`, `AC-F1-3`; DM-2, DM-4; NFR-5; RSK-10).
- The three-way verdict: clean exit 0, partial data at exit 1 through the delivered `exitProjection`, total refusal `no-mappable-source` with no proposal and no write, in the none-admitted, the every-named-file-absent and the admitted-but-all-unmapped arms (F-2; `AC-F2-1`, `AC-F2-2`, `AC-F2-3`; DM-3, DM-7; NFR-6).
- `--file` selection: repeatable bare `.sh` basename, sorted and deduplicated, resolved under the declared directory, the directory never listed when present, the hook never selected by it, an absent named file skipped `no-source`, an unreadable named path skipped `unreadable-source`, and a non-basename value refused at invocation before any filesystem read (F-3; `AC-F3-1`, `AC-F3-2`, `AC-F3-3`; DM-6; NFR-1, NFR-8).
- The declared bounds: 262,144 bytes / 2,000 lines / 64 sources, the exact edges, the 65th source skipped without being read, the hook's measured shape refused as a construct, no truncation, no byte or line emitted, and no operator bound flag (F-4; `AC-F4-1`, `AC-F4-2`; DM-1; NFR-3).
- Static parsing on the skip path: zero child process, shell, `source`, `eval`/`Function`, word splitting, environment read and network call, proven by a canary side effect that never happens and a structure scan with a planted control (F-5; `AC-F5-1`; NFR-2).
- The credential firewall extended to the skip entry, the report, the diagnostic lines, the proposal header and the written document, with the credential-shaped name never the cause of a skip (F-6; `AC-F6-1`; NFR-4).
- `--write` on a partial verdict: created document whose header names read, skipped, absent and unmapped, exit 1, create-only, and no directory or file on a refusal (F-7; `AC-F7-1`; DM-5; NFR-6).
- The verdict in output: `migrate sources:` per present source, `migrate skipped:` per skip, unchanged `mapped`/`unmapped`/`wrote`, `--json` report parity, and a total-refusal summary naming identity, reason and every skip (F-8; `AC-F8-1`; DM-4; NFR-5).
- The documented conversion and proof procedure, and the executable hook procedure, pinned by a doc-conformance check that fails by name (F-9; `AC-F9-1`).
- Determinism, single reads, the delivered clean-run mapping, the unchanged refusal row, and the exactly-nine-reason set (NFR-1, NFR-7; `AC-NFR1-1`, `AC-NFR7-1`).
- The re-pinned delivered surfaces enumerated in §3.5: the byte bound, the three-flag grammar and its message, the eight-reason set and its size, the aggregate `sources[]` shape and the golden fixtures, the help usage and option rows, and the guide, specification, reference-page and registry sentences.

### 1.2 Out of Scope & Known Gaps

- [OUT] **Any grammar extension.** Line-level disclosure, variable-reference resolution, `source` following and conditional evaluation stay refused per source (spec NG-1, §7.2). No case asserts that a dynamic file maps.
- [OUT] **Any execution, sourcing, shell parsing, environment read, child process or network call.** No case may pass by producing one; the canary and the scan fail instead (NG-2, §21).
- [OUT] **Any new error identity, event code, announcement code, state record kind, schema identifier or envelope key.** `TC-MIG-036` asserts the closure; `TC-MIG-038` asserts the reason set is exactly nine.
- [OUT] **Any operator flag that raises or overrides a bound**, including a hook-size flag (NG-4). `TC-MIG-027` asserts the refusal of every bound-shaped flag.
- [OUT] **Merge or update semantics for `--write`.** A partial write consumes the create-only slot and is completed by hand (NG-5, A-3).
- [OUT] **Making the reference host's profile set mappable.** `TC-MIG-041` reproduces the measured shape and asserts the honest total refusal; it is not a claim that a host migrates (NG-7).
- [OUT] **The provider engine, chain resolution, quota evaluation, parks, profiles, watching, simulation, and every other provider subcommand.** Untouched and unasserted here (NG-6).
- [OUT] **Editing TDR-0061 or the GH-374 evidence artifact.** Both are read-only history; `TC-POL-MIG-001`'s historical pins stay as they are (NG-8, NG-9, §22).
- [OUT] **The platform-failure exit-2 path.** It is the delivered unclassified failure path, not a new one; no case invents a platform failure (§8.6 row 10).
- [GAP-T1 — phase ownership] Phase boundaries, task ownership and per-phase test obligations live in `chg-GH-375-plan.yaml`; this plan declares what must be proven, not who runs it.
- [GAP-T2 — "identical to the delivered command" is a tree invariant, never a base-branch diff] `AC-F2-1`, `AC-F9-1` and `AC-NFR7-1` compare against delivered behaviour. A permanent suite may not assert a diff against a moving base (`.ai/rules/testing-strategy.md`). `TC-MIG-035` therefore compares the `provider` branch, `mapped` and `unmapped` against the **committed delivered golden** (`tests/fixtures/provider/golden/migrate-*`, the delivered output) plus the new golden for the per-source header; it never reads `origin/main-tools`.
- [GAP-T3 — a partial `--write` into a missing parent directory is not stated] Spec F-7 says a partial verdict writes the mapped proposal and a none-mappable verdict creates no target directory; it does not say whether a partial write creates the parent directory. The plan asserts the delivered create behaviour for the positive arm (`TC-MIG-031`) and asserts only the refusal arm's *absence* of a directory; see OQ-T1.
- [GAP-T4 — the measured hook shape is a generated fixture, not a 75 KB blob] `TC-MIG-026` and `TC-MIG-041` materialise the shape from a data module and assert the exact byte and line counts (75,217 / 1,672) and the first offending line (133) before running, so the fixture cannot drift silently.
- [GAP-T5 — the conversion procedure's pagination across the two guides is not fixed] `AC-F9-1` names the required statements, not which page carries which. `TC-MIG-033` pins the four intent classes and the proof step on the declared page pair collectively, the bound and the hook procedure on the hook guide, and the per-source sentence on the parks guide (from spec §22); see OQ-T2.
- [GAP-T6 — reference-host evidence is synthetic] The change record states the measured 9-skipped / 0-admitted outcome (DOD-8). `TC-MIG-041` reproduces it from a fixture under `tmp/tmpdir` and never reads `$HOME` or an operator path.

## 2. References

| Reference | Role in this plan |
|---|---|
| [`chg-GH-375-spec.md`](./chg-GH-375-spec.md) **v1.5** | Binding source: **F-1..F-9**, **NFR-1..NFR-8**, **DM-1..DM-8**, **18 ACs** (`AC-F1-1`..`AC-NFR7-1`), **RSK-1..RSK-12**, **DEC-1..DEC-14**, **OQ-1..OQ-6**, **A-1..A-8**, §6 flows 1–8, §8.5 backward compatibility, §8.6 the one verdict/exit table, §16.1 pinned strings (including the mapping-stage disclosure and the skip `summary`), **Appendix A** (closed matrix), **Appendix C** (verdict examples), **Appendix D** (proof matrix), **Appendix E** (moved pins), §26 **DOD-1..DOD-10**. |
| [`TDR-0087`](../../../../doc/decisions/TDR-0087-legacy-provider-migration-amends-tdr-0061-c-3.md) | Authority for the scoped supersession: C-1 account-once, C-2 no execution, C-3 firewall on skip entries, C-4 no false success, C-5 selection containment, C-6 caps, C-7 typed refusals, C-8 determinism, and the six revisit triggers this plan pins as failing arms where they are testable (trigger 5 → `TC-MIG-018`, trigger 6 → `TC-MIG-030`). |
| [`TDR-0061`](../../../../doc/decisions/TDR-0061-legacy-provider-profile-and-hook-migration.md) | Retained clauses: the assignment-only grammar, the name-first firewall, literal-to-literal mapping, bounded reads, brand-neutral defaults and create-only `--write`. Only C-3 and its restatements are superseded. |
| [`TDR-0005`](../../../../doc/decisions/TDR-0005-delivery-result-enum-and-cli-exit-taxonomy.md) | The exit carrier: `exitProjection(data, brand)`, `user-validation` → 1, and `packages/cli/src/projection.ts` as the only module with exit digits (`TC-MIG-020`, `TC-MIG-036`). |
| [`chg-GH-375-pm-notes.yaml`](./chg-GH-375-pm-notes.yaml) | Context only: the PM scope ruling (the reference host's set is evidence, not an acceptance criterion), the TDR obligation, and the phase-7 documentation-impact list. The specification is the source of truth. |
| `./chg-GH-375-plan.yaml` | Phase ownership and per-phase test obligations; owned there and not asserted here (`GAP-T1`). |
| [`.ai/rules/testing-strategy.md`](../../../../.ai/rules/testing-strategy.md) | `bun:test` under `tests/**/*.test.ts`; fixtures never named `*.test.ts`; layers `tests/{structure,behaviour,checks,golden,boundaries}`; permanent suites assert the current tree or HEAD and never a diff against a moving base; goldens regenerate only by an explicit command; `pnpm check` is the aggregate gate; a rule without a failing fixture is a gap. |
| [`.ai/rules/typescript.md`](../../../../.ai/rules/typescript.md) | Strict typing, injected clock and ports, data-only contracts, pure domain, adapters own I/O, injected fakes over `mock.module`. |
| [`doc/templates/test-plan-template.md`](../../../templates/test-plan-template.md) | Structural template for this document (front matter, sections, case fields). |
| [`chg-GH-377-test-plan.md`](../../2026-11/2026-11-22--GH-377--provider-profile-consumes-parks/chg-GH-377-test-plan.md) | Format precedent: verification-map framing, exact-set-equality discipline, declared assertion bases, per-case negative controls, and the `TMPDIR=$PWD/tmp/tmpdir` gate-environment note. |
| [`chg-GH-350-test-plan.md`](../../2026-11/2026-11-19--GH-350--provider-policy/chg-GH-350-test-plan.md) | Owner of the delivered migration cases this plan re-pins (`TC-MIG-001`..`TC-MIG-015`) and of the delivered canary and golden patterns. |
| [`chg-GH-374-test-plan.md`](../../2026-11/2026-11-20--GH-374--provider-policy-adoption/chg-GH-374-test-plan.md) | Owner of the evidence artifact pin (`TC-POL-MIG-001`) and the migrator tree-invariant pin (`TC-POL-MIG-002`) that this change re-pins outside the artifact. |
| **Delivered suites this change extends** | `tests/behaviour/provider-migrate.test.ts`, `tests/checks/provider-migrate-cli.test.ts`, `tests/checks/provider-migrate-secrets.test.ts`, `tests/checks/provider-evidence-bounds.test.ts`, `tests/structure/provider-contract.test.ts`, `tests/structure/provider-policy-adoption-reference.test.ts`, `tests/structure/provider-composition-absence.test.ts`, `tests/structure/content-inventory.test.ts`, `tests/checks/doc-conformance.test.ts`, `tests/golden/provider-migrate-golden.test.ts`. |
| **Delivered suites consumed as unedited controls** | `tests/checks/provider-legacy-reads.test.ts` `TC-INDEP-001/002` (no runtime read of a legacy path), `tests/structure/supervision-error-family.test.ts` (`provider.migrate.refused` consequence/projection), `tests/structure/error-table.test.ts` and `tests/checks/error-table-sync.test.ts` (the identity row and its doc binding), `tests/structure/provider-composition-absence.test.ts` `TC-MIG-004` (the delivered static scan — extended by `TC-MIG-029`), `tests/checks/provider-entrypoint-reachability.test.ts` (the member remains reachable by its delivered argv builder). A case that relies on one of these labels it a control and does not rename it. |
| **Delivered seams consumed under test** | `createConfigProgram` / `runCli` (`packages/cli/src/edge.ts`, `packages/cli/src/index.ts`), the provider command definition and its `exitProjection` (`packages/cli/src/commands/provider.ts`), `PROVIDER_MIGRATE_*` (`packages/core/src/contracts/provider.ts`), `parseProviderMigrateSource` / `buildProviderMigrationProposal` / `renderProviderMigrateProposal` / `PROVIDER_MIGRATE_REFUSAL_REASONS` (`packages/core/src/provider/migrate.ts`), `readProviderMigrateSources` (`packages/adapters/src/file/provider-migrate-source.ts`), `ERROR_TABLE` (`packages/core/src/contracts/error-table.ts`), `projectExitCode` (`packages/cli/src/projection.ts`). |
| **Test harness and fixtures** | `tests/fixtures/state/harness.ts` (`makeIdentity`, `makeTempRoot`, `openStore`, `removeRoot`); existing `tests/fixtures/provider/golden/{migrate-proposal.txt,migrate-report.txt}`; existing `tests/fixtures/provider/contract-inventory.json`; new `tests/fixtures/provider/migrate/{cases.ts,hook-shape.ts,canary-execution.ts,credentials.ts,bounds.ts,selection.ts,reference-host.ts,mixed-directory.ts,mapping-disclosure.ts,duplicate-name.ts}`; new golden siblings under `tests/fixtures/provider/golden/`. The `TC-MIG-024` symlink arms use the real scratch tree through the delivered counting wrapper and add no module. The shared `facts.ts` recorder was removed in phase 6; the behaviour suite uses its own inline recorder. |
| **Gate environment precedent** | `TMPDIR=$PWD/tmp/tmpdir` for every recorded gate command (GH-346/GH-350/GH-377 precedent). |
| **Gates deliberately not test cases** | `./scripts/lint-commit-range.sh --base main-tools` is the supplementary pre-PR commit-message gate; the migration has no behaviour there, so it is evidence, never a `TC-`. |
| **Ticket** | GitHub issue `juliusz-cwiakalski/agentic-delivery-os#375`, milestone "M4: Jaiship-native delivery", story M4-S17. |

## 3. Coverage Overview

All **18** acceptance criteria map to at least one named case and no case is an orphan. This plan adds **28** cases in the existing `TC-MIG-###` namespace — `TC-MIG-016`..`TC-MIG-043`, continuing above the delivered maximum of `TC-MIG-015` (`rg -o "TC-MIG-[0-9]+" tests | sort -u` at authoring time) — and re-pins the delivered cases whose assertions move, listed with their exact new expectations in §3.5 (P-7..P-20, P-34 and P-35), while the historical pins (P-29..P-33) are declared unmoved.

Coverage is deliberately uneven where a criterion spans independent observables: `AC-NFR7-1` by five (`TC-MIG-022`, `TC-MIG-035`, `TC-MIG-036`, `TC-MIG-038`, `TC-MIG-040`), `AC-F2-3` by four (`TC-MIG-021`, `TC-MIG-022`, `TC-MIG-025`, `TC-MIG-041`), `AC-F1-1` by three (`TC-MIG-016`, `TC-MIG-018`, `TC-MIG-039`), `AC-F4-2` by three (`TC-MIG-027`, `TC-MIG-038`, `TC-MIG-039`), `AC-F5-1` by three (`TC-MIG-028`, `TC-MIG-029`, `TC-MIG-042`), and `AC-F2-1`, `AC-F2-2`, `AC-F3-1`, `AC-F3-2`, `AC-F4-1` and `AC-NFR1-1` by two each; the remaining seven criteria each have one owning case, including the new `AC-F1-3` (`TC-MIG-042`).

**Identifier scoping (declared).** Every new case stays inside `TC-MIG-###`, so no new prefix is introduced. New `describe` titles are prefixed `GH-375`; delivered titles are never renamed and delivered numbers are never reused.

**Permanent-suite discipline.** Two clauses that read as "unchanged since before" (`AC-F2-1`'s delivered mapping, `AC-NFR7-1`'s clean-run parity) are converted into tree invariants over committed goldens (`TC-MIG-035`), not diffs against a moving base (`GAP-T2`).

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Criterion (condensed) | TC ID(s) | Status |
|---|---|---|---|
| AC-F1-1 | A synthetic directory holding one dynamic profile (first offending line known) and three static profiles, with the hook absent, exits 1 with proposal and report as data and no error identity; every static file is `state: read` and its names are `mapped`; the dynamic file is `state: skipped`, reason `dynamic-value`, with its line and no content; the hook is `absent`; `migrate skipped:` names exactly that file; the dynamic file first, middle and last in sorted order yields the identical mapped set, the identical skipped row and byte-identical stdout, compared with the dynamic basename normalised (OQ-T7) | TC-MIG-016, TC-MIG-018, TC-MIG-039 | Covered |
| AC-F1-2 | With two admitted and one skipped source, every name mapped from the admitted sources is unchanged by the skip's presence, position and reason, and a control run over the same directory with the skipped source removed yields the same mapped entries | TC-MIG-017 | Covered |
| AC-F1-3 | A source inside the grammar declaring the mapping table's only flag name with a non-accepted literal (`ADOS_ZAI_QUOTA_DISABLED=yes`) stays admitted (`state: read`), the name is disclosed `unmapped` and omitted, no literal is emitted, and no mapping-stage refusal is raised; the run exits 0 when another admitted name maps and refuses `no-mappable-source` when nothing maps; `0` and `1` still map the flag; **and** a per-agent model derivation whose profile literal or agent token is a prototype key (`__proto__`, `prototype`, `constructor`) discloses that derived name `unmapped`, emits no mapping target, keeps the source admitted and the verdict typed, and never ends in an unclassified internal fallback (DM-8) | TC-MIG-042 | Covered |
| AC-F2-1 | Given a static directory with no hook (or a static hook) and at least one name that maps, every source is admitted, nothing is skipped and the run exits 0; the proposal's `provider` branch, `mapped` and `unmapped` equal the delivered command's for the same inputs while the header and `sources[]` name each source individually; no error identity and no `migrate skipped:` | TC-MIG-019, TC-MIG-035 | Covered |
| AC-F2-2 | With at least one admitted source, at least one skipped source **and at least one name mapped**, the envelope is a success carrying `data.proposal` and `data.report`, no error identity is raised, the report names every mapped and every skipped source, the summary names the mapped count and each skip, and the exit is exactly 1 through `user-validation`, with no exit digit literal added outside the projection module | TC-MIG-020, TC-MIG-036 | Covered |
| AC-F2-3 | With selected sources and no mappable name — none admitted, every named `--file` target absent, or every admitted source's names all `unmapped` — the run refuses `provider.migrate.refused (no-mappable-source)`; the summary names every skipped source with reason and optional line and, in the all-unmapped arm, each admitted source and each of its unmapped names (names only, never a value, none truncated); no proposal is emitted (human stdout carries no proposal and the summary goes to the diagnostic stream; `--json` stdout carries the error envelope and never `data`); nothing is written; no target directory is created; and the exit is 1 | TC-MIG-021, TC-MIG-022, TC-MIG-025, TC-MIG-041 | Covered |
| AC-F3-1 | With four static profiles, `--file b.sh --file d.sh` reads only those two, never lists the directory (asserted on the injected fact source), names exactly those two profile sources plus the hook kind, yields the mapped set of a control directory holding only those two, and reordered or repeated flags produce byte-identical output with each file read once | TC-MIG-023, TC-MIG-037 | Covered |
| AC-F3-2 | `../x.sh`, `a/b.sh`, `/tmp/x.sh` and `foo` are each refused at invocation as `input.value.rejected` with the pinned message, the fact source records zero reads and zero listings, no source is selected, and the exit is 1, proving a non-basename value never reaches the filesystem and can never select the hook | TC-MIG-024, TC-MIG-037 | Covered |
| AC-F3-3 | With `--file present.sh --file absent.sh --file unreadable.sh` and a static hook, `present.sh` is admitted and mapped, `absent.sh` is skipped `no-source` by name, `unreadable.sh` is skipped `unreadable-source` by name, neither skip aborts the others, the hook is read and admitted, and the verdict is partial at exit 1; with `--hook <absent>` the hook is `absent` independently of `--file` | TC-MIG-025 | Covered |
| AC-F4-1 | A fixture of the shipped hook's shape (75,217 bytes, 1,672 lines, program-shaped) is admitted to parsing and skipped `shell-construct` at its first offending line with no size reason; 262,145 bytes is skipped `oversized-source` naming `PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144`; 2,001 lines is skipped `oversized-source` naming `PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000`; each of those over-cap sources beside a mapped source on a partial verdict carries the same declared-bound summary in the `migrate skipped:` line, the partial summary, the `# sources skipped:` header, the `--json` row and the written header; in every case no byte or line of the source appears in any output and no source is truncated | TC-MIG-026, TC-MIG-027 | Covered |
| AC-F4-2 | 262,143 and 262,144 bytes are read and parsed, 2,000 lines are read and parsed, 64 selected sources are all read, and a 65th selected source is skipped `oversized-source` naming `PROVIDER_MIGRATE_MAX_SOURCES = 64` without being read; a 65th selected source beside a mapped source on a partial verdict carries `declares more than PROVIDER_MIGRATE_MAX_SOURCES = 64` in the `migrate skipped:` line, the partial summary, the header, the `--json` row and the written header; an unknown flag, including a bound-shaped flag, is refused by the invocation grammar with `fallback.invocation`, naming the flag, and no bound is raised or overridden | TC-MIG-027, TC-MIG-038, TC-MIG-039 | Covered |
| AC-F5-1 | A skipped source whose lines hold a command substitution that would create a canary file, a `source` line pointing at a second file, and a conditional never creates the canary, never reads the sourced file (recorded on the fact source), performs zero child processes, shells, environment reads and network calls, and the structure scan finds no child-process, shell, `eval` or `Function` reference in the reader, parser or command; **and** no input that supplies a prototype-key value (`__proto__`-shaped assignment name, `__proto__`-valued table lookup, or a prototype-key derived profile/agent segment) leaves any `Object.prototype` mutation observable after the run, every constructed path node is an own property, and the verdict stays typed (DM-8, NFR-2) | TC-MIG-028, TC-MIG-029, TC-MIG-042 | Covered |
| AC-F6-1 | Across the clean, partial and total-refusal verdicts and the `--write` path, a credential-shaped name's canary value never appears in stdout, stderr, the envelope, the report, the diagnostic lines, the single refusal summary, the proposal header or the written document; the credential name is never the skip cause; an admitted credential name contributes only a reference in `mapped` | TC-MIG-030 | Covered |
| AC-F7-1 | On a partial verdict with an absent target, `--write` creates the document whose header names each source read, each skipped source with reason and line, the absent kinds and the unmapped names, and exits 1; an existing target refuses `target-exists` and is byte-identical afterwards; with no mappable source the run refuses `no-mappable-source`, writes nothing and creates no target directory | TC-MIG-031 | Covered |
| AC-F8-1 | Given a clean or partial verdict, each carrying data: the human stream lists `migrate sources:` with one entry per present source and its state, `migrate skipped:` with one entry per skipped source carrying its reason, its line where present and its declared-bound summary where the skip is an over-cap source (present only when a source is skipped), and keeps `migrate mapped:`, `migrate unmapped:`, `migrate wrote:`; the header's `# sources skipped:` segment carries the same entries with that summary; `--json` `data.report` carries the same facts; **and given a total refusal:** only the single refusal summary — the identity, the reason, every skipped source with reason and its declared-bound summary where it has one, and in the all-unmapped arm each admitted source and each of its unmapped names (names only, never a value) — with no report, no `data` member, no `migrate sources:`/`migrate mapped:` line family, and `--json` stdout carrying only the error envelope | TC-MIG-032 | Covered |
| AC-F9-1 | The guides state the dynamic-profile conversion naming seats, chains, peak windows and budgets with the `provider simulate --fixture <path>` proof and its zero-write, zero-credential, zero-network properties; the executable hook procedure (read the reason, declare the intent, prove with `provider simulate`, retire the hook); the over-cap refusal without truncation; and the new bound values; and a doc-conformance check pins those phrases and fails if one is absent | TC-MIG-033 | Covered |
| AC-NFR1-1 | Identical source bytes and an identical selected set produce byte-identical stdout, diagnostic lines and report JSON across three repeats, two independent compositions, and reordered or repeated `--file` flags; each source is read exactly once; directory order, flag order and repetition are never inputs | TC-MIG-034, TC-MIG-043 | Covered |
| AC-NFR7-1 | Given an invocation using none of the new surface, a static directory with no hook and at least one name that maps, the proposal's `provider` branch, `mapped` and `unmapped`, and the exit code are identical to the delivered command's, the header and `sources[]` name each source individually and no error identity appears; **the delivered all-unmapped run replayed is the total refusal `no-mappable-source` at exit 1** (the accepted change recorded in §8.5, NFR-7 and TDR-0087); the refusal identity row is unchanged and the reason set is exactly the delivered eight plus `no-mappable-source`, every delivered reason keeping its meaning | TC-MIG-022, TC-MIG-035, TC-MIG-036, TC-MIG-038, TC-MIG-040 | Covered |

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

No endpoint, event, message or envelope key is added (spec §8.1, §8.2, NG-3). The interface surface is the migration report, the skip entry, the proposal header, the invocation grammar and the exit projection.

| ID | Element | TC ID(s) | Status |
|---|---|---|---|
| DM-1 | Declared read bounds: 262,144 bytes (was 65,536), 2,000 lines and 64 sources unchanged; one value moved; worst case 16 MiB | TC-MIG-026, TC-MIG-027, TC-MIG-038 | Covered |
| DM-2 | Source-state vocabulary and the skip entry: `read` carries `kind`/`path`/`bytes`; `skipped` carries `kind`/`path`/`reason`, `line` only when the grammar located it, and the optional content-free `summary` for a cap skip (`is <n> bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144`, `is <n> lines; PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000`, `declares more than PROVIDER_MIGRATE_MAX_SOURCES = 64`); `absent` is the delivered kind-level row; no content beyond `path` and that summary; no separate `skipped[]` | TC-MIG-016, TC-MIG-018, TC-MIG-025, TC-MIG-027, TC-MIG-031 | Covered |
| DM-3 | The closed reason set of nine, with the Appendix A scope per reason (skip-only, whole-run-only, both) and `no-mappable-source` added; a mapping-stage non-mappable literal is never a reason | TC-MIG-021, TC-MIG-022, TC-MIG-038, TC-MIG-039, TC-MIG-040, TC-MIG-042 | Covered |
| DM-4 | The report: per-source `sources[]`, `mapped[]` (`{name, target}`), `unmapped[]` (names), `writtenPath?`; for a data-bearing verdict every selected present source appears exactly once, the union with absent-kind rows is disjoint, order is deterministic and one mapped entry exists per name from the first declarer; a total refusal has no report and is accounted for by its single summary (every skipped source, and in the all-unmapped arm every admitted source and each of its unmapped names) | TC-MIG-018, TC-MIG-019, TC-MIG-032, TC-MIG-043 | Covered |
| DM-5 | The proposal header: delivered lines plus `# sources skipped: <path> (<reason>[ at line <n>][: <summary>]); ...`, only when a skip exists, carrying each cap skip's declared-bound summary and never carrying content | TC-MIG-027, TC-MIG-031, TC-MIG-032 | Covered |
| DM-6 | The invocation grammar `... [--file <name>]... [--write]`: `--file` requires a value, is repeatable, one member per occurrence, with the pinned foreign-flag and value-shape messages | TC-MIG-023, TC-MIG-024, TC-MIG-037 | Covered |
| DM-7 | The migrate exit projection: `user-validation` when the report carries at least one skipped source, `success` otherwise; the projection module remains the only holder of exit digits | TC-MIG-020, TC-MIG-036 | Covered |
| DM-8 | Path construction and derived-segment validity: the three data-derived segments are the per-agent model profile literal, its lowercased agent token and the credential reference name; a profile literal or agent token that is a prototype key (`__proto__`, `prototype`, `constructor`) is disclosed `unmapped` and omitted at a typed verdict; a credential reference that derives a prototype key is placed as an own key and the proposal is refused `proposal-invalid` (documented limitation, no new AC); every constructed node is created and read as an own property, so no input mutates `Object.prototype`, and `mapped[]` never names a target the emitted branch does not contain | TC-MIG-042 | Covered |

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Requirement | TC ID(s) | Status |
|---|---|---|---|
| NFR-1 | Determinism and single reads: byte-identical surfaces across repeats and compositions; one read per source; directory order, flag order and repetition never inputs; a duplicate name resolves to the first declarer deterministically | TC-MIG-034, TC-MIG-023, TC-MIG-043 | Covered |
| NFR-2 | Hermeticity and no execution/shared-state mutation: zero child processes, shells, `source` calls, `eval`/`Function` references, word splitting, glob expansion, environment reads and network calls, proven by a scan and a canary that is never created; **and** zero mutation of any shared or global object — every constructed path node is an own property, so no parsed name or value can create or traverse an inherited property or write onto `Object.prototype` | TC-MIG-028, TC-MIG-029, TC-MIG-042 | Covered |
| NFR-3 | Bounded reads: three declared caps; an over-cap source skipped naming the source and the bound; zero bytes or lines emitted; no truncation; no override flag; worst case ≤ 16 MiB | TC-MIG-026, TC-MIG-027, TC-MIG-039 | Covered |
| NFR-4 | Credential secrecy: zero credential values in stdout, stderr, the envelope, the report, the header, the diagnostics or a written document; a byte scan for planted canaries returns zero matches | TC-MIG-030 | Covered |
| NFR-5 | Verdict completeness: for a data-bearing verdict, exactly one `sources[]` row per selected present source, every skip row carrying a closed reason, a line for a grammar reason, and the declared-bound summary for a cap skip, with derived counts agreeing with the rows; a total refusal has no report and is accounted for by its single summary (every skipped source, and in the all-unmapped arm every admitted source and each of its unmapped names); zero silent omissions either way; a mapping-stage disclosure names every unmapped name | TC-MIG-018, TC-MIG-027, TC-MIG-032, TC-MIG-042 | Covered |
| NFR-6 | Exit honesty: exit 0 requires ≥ 1 admitted, 0 skipped and ≥ 1 mapped; a partial verdict is data-bearing at exit 1; a total refusal is exit 1 with no proposal and no write; zero exit literals added outside the projection module | TC-MIG-019, TC-MIG-020, TC-MIG-021, TC-MIG-031, TC-MIG-036 | Covered |
| NFR-7 | Backward compatibility: the same `provider` branch, `mapped`/`unmapped` and exit 0; the extensions are per-source naming, the `skipped` state and one reason; **two delivered outcomes change by decision and are recorded rather than folded into parity**: a non-mappable mapping-table literal becomes an `unmapped` disclosure instead of a whole-run `dynamic-value` refusal (DEC-11), and an admitted set whose names are all `unmapped` becomes `no-mappable-source` at exit 1 instead of the delivered exit 0 (DEC-3); the identity row unchanged; every delivered reason keeps its meaning | TC-MIG-022, TC-MIG-035, TC-MIG-036, TC-MIG-038, TC-MIG-040 | Covered |
| NFR-8 | Selection containment: zero filesystem reads or writes outside the declared directory caused by a `--file` value; a separator/`..`/absolute/non-`.sh` value performs zero filesystem operations | TC-MIG-023, TC-MIG-024 | Covered |

### 3.4 Definition of Done Coverage (spec §26)

Every item in spec §26 is observed by a named case or by a declared gate command. **DOD-6, DOD-9 and DOD-10 are gate evidence, not test cases** — they describe post-change documentation, delivery hygiene and the ledger, none of which a `tests/**` suite can assert about itself.

| DOD | Item (condensed) | Evidence | Kind |
|---|---|---|---|
| DOD-1 | Every functional and NFR criterion is green. | The §3.1 matrix maps all 18 criteria to named cases; `TMPDIR=$PWD/tmp/tmpdir pnpm check` exits 0 with every owning case green, none skipped, disabled or vacuous. | Cases + aggregate gate |
| DOD-2 | The verdict accounts for every selected source. | `TC-MIG-018` asserts one row per selected present source, the disjoint absent-kind union and agreeing counts; `TC-MIG-016` places the skip first, middle and last; `TC-MIG-017` removes it as the control. | Cases |
| DOD-3 | No execution is observed, not claimed. | `TC-MIG-028` records the canary never created and the sourced file never read across all three verdicts; `TC-MIG-029` scans reader, parser and command with a planted control. | Cases |
| DOD-4 | The hook is refused for what it is, with an executable procedure. | `TC-MIG-026` proves `shell-construct` at line 133 and never `oversized-source` on the measured shape; `TC-MIG-033` pins the hook procedure and the `provider simulate` proof step in the guide. | Cases |
| DOD-5 | The verdict names mapped and skipped sources with reasons in the surface each verdict has. | For a clean or partial verdict `TC-MIG-032` covers the report, `--json`, and the diagnostic streams, and `TC-MIG-031` the written header; for a total refusal `TC-MIG-032` asserts the single summary names the identity, the reason, every skipped source and (in the all-unmapped arm) every admitted source and unmapped name, with no report and no `data`. | Cases |
| DOD-6 | Current-truth documentation carries no residual gap. | `@doc-syncer` reconciles every page named in spec §22 and a residual-gap sweep over that set finds zero statement presenting the whole-run refusal, the three-flag grammar or the 65,536-byte bound as current; `TC-MIG-033` and `TC-MIG-037` pin the replacements. | **Gate evidence (phase 7) + two cases** |
| DOD-7 | The vocabulary and the exit carrier are intact. | `TC-MIG-036` proves the identity row, the nine-reason set and the exit-digit census; `TC-MIG-038` proves the constants and the export inventories. | Cases |
| DOD-8 | The reference-host evidence is recorded once, as evidence. | `TC-MIG-041` reproduces the measured 9-skipped / 0-admitted shape from a synthetic fixture and asserts the honest total refusal; no acceptance criterion depends on it. | Case (evidence) |
| DOD-9 | Delivery hygiene and platform state are as declared. | Every commit through the `commit` primitive; the PR open against `main-tools` and unmerged; TDR-0087 present, `Proposed`, indexed; TDR-0061 and the GH-374 artifact unedited. | **Gate evidence only** |
| DOD-10 | The delivery ledger and the gates support the claim. | Every declared plan phase complete with a per-phase pm-notes `notes:` entry; review `PASS`; quality gates green; `./scripts/lint-commit-range.sh --base main-tools` reports `PASS` and is recorded. | **Gate evidence only** |

### 3.5 Re-pin Inventory (delivered pins that move, and the pins that must not)

Each row names the file, the exact assertion that moves, and the case that owns the new expectation. A row marked **must not move** is asserted unchanged by a control.

| # | File | Delivered assertion / value | New pin | Owner |
|---|---|---|---|---|
| P-1 | `packages/core/src/contracts/provider.ts` | `PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 65536` | `262144`; `MAX_LINES = 2000` and `MAX_SOURCES = 64` unmoved | `TC-MIG-038` |
| P-2 | `tests/structure/provider-contract.test.ts:143` | `expect(PROVIDER_MIGRATE_SOURCE_MAX_BYTES).toBe(65536)` | `.toBe(262144)`; the "five declared bound constants" test title stays | `TC-MIG-038` |
| P-3 | `tests/fixtures/provider/contract-inventory.json:200` | `"migrateSourceMaxBytes": 65536` | `262144` | `TC-MIG-038` |
| P-4 | `tests/structure/provider-policy-adoption-reference.test.ts:1628` | `expect(PROVIDER_MIGRATE_SOURCE_MAX_BYTES).toBe(65536)` | `.toBe(262144)` | `TC-MIG-038` |
| P-5 | `tests/structure/provider-policy-adoption-reference.test.ts:1632-1652` | The reason block parses to exactly eight reasons and `toHaveLength(8)` | Nine, adding `no-mappable-source`; `toHaveLength(9)`; the same set is asserted in `TC-MIG-038` | `TC-MIG-038` |
| P-6 | `tests/structure/provider-policy-adoption-reference.test.ts:1679` | `"migrate legacy accepts only --profiles-dir, --hook and --write"` | `"migrate legacy accepts only --profiles-dir, --hook, --file and --write"` | `TC-MIG-037` |
| P-7 | `tests/behaviour/provider-migrate.test.ts:775-793` (`TC-MIG-011`) | bytes `[65535, 65536, 65537]` accepted/accepted/refused naming `MAX_BYTES = 65536` | `[262143, 262144, 262145]`, refused arm naming `MAX_BYTES = 262144`; also assert the last line of the admitted 262,144-byte file maps (no truncation) | `TC-MIG-027` |
| P-8 | `tests/behaviour/provider-migrate.test.ts:815-836` (`TC-MIG-011`) | 65th source refuses the **whole run** `MAX_SOURCES = 64`; the same all-unmapped fixture is expected to exit 0 at 64 | The 65th source is a skip entry in the single summary naming `PROVIDER_MIGRATE_MAX_SOURCES = 64`, **not read**; the run is the total refusal `no-mappable-source` because the 64 admitted sources map nothing (fixture B). The 64-source arm uses **different** sources that map at least one name and is a clean exit-0 run (fixture A); the 64-plus-hook arm is partial (hook is the 65th, skipped by count) and the 65-plus-hook arm names both count skips in the summary. A total refusal emits no `data.report`, so a skip entry is read from the summary, not a report row | `TC-MIG-027` |
| P-9 | `tests/behaviour/provider-migrate.test.ts:984-1000` | `PROVIDER_MIGRATE_REFUSAL_REASONS` deep-equals eight names and `new Set(...).size === 8` | Nine names and size 9; the ordering stays the delivered order with `no-mappable-source` appended | `TC-MIG-038` |
| P-10 | `tests/behaviour/provider-migrate.test.ts:418-431` (`TC-MIG-003`) | Title and comment "anything outside the subset refuses the whole run"; each of 16 constructs asserts `error.code`, `summary` reason/path/line, no proposal in stdout | The source is **skipped**; a lone refused source still yields a total refusal whose summary names reason, path and line, but the test may not claim the refusal is of the run for a mixed set (that becomes `TC-MIG-016`); the 16 construct rows keep their reason and line, and the no-proposal assertion becomes the human/`--json` pair (`TC-MIG-021`) | `TC-MIG-039` |
| P-11 | `tests/behaviour/provider-migrate.test.ts:567-589` (`TC-MIG-006`) | `ADOS_ZAI_QUOTA_DISABLED=yes` refuses `dynamic-value` and ends the run | The source stays **admitted**; the flag name is disclosed `unmapped` by name and omitted, no literal emitted, no mapping-stage refusal. With `ADOS_ZAI_PEAK_START_UTC=21600` beside it the run exits **0** and `report.unmapped` contains `ADOS_ZAI_QUOTA_DISABLED`; alone (nothing maps) it is the total refusal `no-mappable-source` naming the admitted source and the unmapped name. The `1`/`0`/absent arms keep their mapping assertions. The per-source summary is asserted by `TC-MIG-042`, and `TC-MIG-006` retains the accepted-literal table | `TC-MIG-042` (with `TC-MIG-006` re-pinned) |
| P-12 | `tests/behaviour/provider-migrate.test.ts:594-627` (`TC-MIG-007`) | A file of five unmappable names exits **0** with `mapped: []` and a disclosure list | A run with no mapped name is a total refusal `no-mappable-source` (the delivered expectation is reversed by DEC-3); the disclosure assertion moves to a mixed run that maps one name and discloses the rest. The five-name fixture does not carry the mapping-table flag, so DEC-11 does not apply to it | `TC-MIG-022` |
| P-13 | `tests/behaviour/provider-migrate.test.ts:236-291` (`TC-MIG-001`) | `no-source` when both kinds absent; aggregate `sources[]` rows looked up by `kind` | `no-source` unchanged; the `kind` lookup becomes a path lookup because there may be several profile rows; the profiles-only and hook-only arms keep exit 0 | `TC-MIG-040` (whole-run meaning) and `TC-MIG-018` (rows) |
| P-14 | `tests/behaviour/provider-migrate.test.ts:838-865` (`TC-MIG-011`) | An unreadable hook or profile file yields a whole-run `unreadable-source` | A selected unreadable source is a skip; with no admitted source the refusal reason is `no-mappable-source` and the summary carries the `unreadable-source` skip line. The *directory-unlistable without `--file`* arm keeps the whole-run `unreadable-source` | `TC-MIG-025`, `TC-MIG-040` |
| P-15 | `tests/golden/provider-migrate-golden.test.ts:149-164` and `tests/fixtures/provider/golden/{migrate-proposal.txt,migrate-report.txt}` | `# sources read:` names the profiles **directory**; `sources[]` is `profiles:read` (with the directory path) + `hook:absent` | The delivered pair is the **unmoved control** (P-32) and is never rewritten: its assertions at `:149-150` and `:162-163` are restructured to compare only the parsed `provider` branch and the `mapped`/`unmapped` entries, never the header or `sources[]`. The new per-source clean/partial/refusal goldens are **new files beside it**, produced once against the new implementation and committed; the update switch is scoped to those new files only, and no `MIGRATE_GOLDEN_UPDATE=1` run may target `migrate-proposal.txt` or `migrate-report.txt` | `TC-MIG-035` |
| P-16 | `tests/checks/provider-migrate-cli.test.ts:180-184` (`TC-MIG-014`) | `sources.map(kind:state)` equals `["profiles:read","hook:absent"]` and `sources[0].bytes > 0` | Exactly one profile row by path with `bytes > 0` plus the hook absent row; the mapped and unmapped lists are unchanged | `TC-MIG-032` |
| P-17 | `tests/checks/provider-migrate-secrets.test.ts` (`TC-MIG-005`) | Direct `parseProviderMigrateSource` arms assume a per-file result with a whole-run refusal shape; the surfaces scanned exclude a skipped source | The parser's declared per-source outcome is used; a skipped source's path, reason and line are scanned for canaries; the seven delivered credential suffixes (`_API_KEY`, `_API_TOKEN`, `_ACCESS_TOKEN`, `_SECRET`, `_PASSWORD`, `_PRIVATE_KEY`, `_CLIENT_SECRET`) stay | `TC-MIG-030` |
| P-18 | `tests/checks/provider-evidence-bounds.test.ts:330-360` | `readProviderMigrateSources(...)` returns `{ok:false, reason:"oversized-source"}` and reads 0; the unsized arm uses `"A".repeat(MAX+1)` | The per-source outcome shape and the new selection input; the size-first property is retained (`reads === 0`), and the unsized arm's skip row carries `oversized-source` | `TC-MIG-027` |
| P-19 | `tests/structure/content-inventory.test.ts:395` and `:3097-3110` | Exact exported-member lists for `adapters/src/file/provider-migrate-source.ts` (`["readProviderMigrateSources"]`) and `core/src/provider/migrate.ts` (eleven members) | Every newly exported member of the per-source verdict, the selection and the skip shape must be listed; any extra or missing export fails by name | `TC-MIG-038` |
| P-20 | `tests/structure/provider-composition-absence.test.ts:100-130` (`TC-MIG-004`) | The scan forbids `child_process`, `Bun.$`, `Bun.spawn`, `spawn(`, `execFile`, `new Function`, `eval(`, `node:vm`, `node:fs`, `node:http`, `process.env` in `migrate.ts` and all but `pre-opencode-iteration` in the reader | Unchanged set; the reader may hold the hook name and the selection rule, so its allowed string set is declared rather than loosened; the command module joins the scan | `TC-MIG-029` |
| P-21 | `tests/checks/doc-conformance.test.ts:1550` (`GH350_PHASE6_ROWS`) | Required phrase `"PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 65536"` on `doc/guides/zai-peak-hours-hook.md` | `"... = 262144"`, plus the hook procedure and the no-truncation phrase | `TC-MIG-033` |
| P-22 | `tests/checks/doc-conformance.test.ts:2085` (`GH350_PHASE7_ROWS`) | Required phrase `"bounded at 64 sources of 65536 bytes and 2000 lines each"` on `doc/spec/nonfunctional.md` | `"bounded at 64 sources of 262144 bytes and 2000 lines each"` (the stale 65536 phrase becomes a stale arm) | `TC-MIG-033` (phrase added to the GH-375 rows) |
| P-23 | `doc/guides/provider-conditions-and-parks.md:160-164` | "It refuses the whole run ... rather than emitting a partial artifact" | The per-source verdict sentence, `no-mappable-source`, the four intent classes and the `provider simulate --fixture <path>` proof | `TC-MIG-033` |
| P-24 | `doc/spec/features/feature-provider-engine.md:222` (and the CLI surface row) | The three-flag surface and "refuses the whole run rather than producing a partial artifact" | `--file` in the surface row; the per-source verdict; phase-7 obligation, not a test assertion of prose beyond `TC-MIG-033`/`TC-MIG-037` | `TC-MIG-037` (usage/flag) and DOD-6 (prose) |
| P-25 | `doc/planning/oss-tooling/milestones/m1/commands/provider.md:20,161,167,175` | Usage line and heading carry three flags; exit status describes refusal only | Usage line, option table row `--file <name>` and the exit-status paragraph (0 clean / 1 partial or refusal / 2 platform) | `TC-MIG-037` |
| P-26 | `doc/planning/oss-tooling/cli-command-registry.md:146` | `migrate legacy [--profiles-dir] [--hook] [--write]` | `migrate legacy [--profiles-dir] [--hook] [--file <name>]... [--write]` and the per-source verdict phrase | `TC-MIG-037` |
| P-27 | `packages/cli/src/help.ts:1316,1328-1333,1409` | Family and provider-page usage lines with three flags; three option rows | Both usage lines gain `[--file <name>]...`; one option row is added in both places with the pinned text | `TC-MIG-037` |
| P-28 | `packages/cli/src/commands/provider.ts` (foreign-flag message) | `migrate legacy accepts only --profiles-dir, --hook and --write` | `... --profiles-dir, --hook, --file and --write`; the value-shape message is added | `TC-MIG-037`, `TC-MIG-024` |
| P-29 | `tests/structure/provider-policy-adoption-reference.test.ts:1597-1610` (`TC-POL-MIG-001`) | The GH-374 artifact contains `PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 65536`, `75215`, `ados-agent-tiers.sh:11` | **Must not move.** The artifact is historical record (NG-8). The assertion is retained verbatim as the control that the history was not rewritten | control |
| P-30 | `tests/structure/supervision-error-family.test.ts:92`, `tests/structure/error-table.test.ts:771,2388,3594`, `tests/checks/error-table-sync.test.ts:1853` | `provider.migrate.refused` presence, consequence `not_landed`, projection `user-validation` | **Must not move** — the identity row is invariant (§8.5); `TC-MIG-036` re-asserts the row content explicitly | control |
| P-31 | `tests/checks/provider-legacy-reads.test.ts` `TC-INDEP-001/002` | Both legacy paths absent: policy resolves with zero reads; present-but-inert artifacts are ignored | **Must not move** — no runtime path reads legacy files (TDR-0061 C-5 retained) | control |
| P-32 | `tests/golden/migrate-*` retained siblings; `tests/fixtures/provider/golden/migrate-proposal.txt` | The delivered proposal header and aggregate report | The delivered file becomes the **delivered control** for `provider`/`mapped`/`unmapped` in `TC-MIG-035` and is not deleted; the new golden is added beside it | `TC-MIG-035` |
| P-33 | `chg-GH-350-test-plan.md`, `chg-GH-374-test-plan.md`, `chg-GH-375-spec.md` §16.1 | Historical plans and the spec's own pinned strings | **Must not move** — change artifacts are history; the spec's §16.1 strings are the source for the new pins | control |
| P-34 | `tests/behaviour/provider-migrate.test.ts:929` (`TC-MIG-013`) | `expect(result.error?.summary).toContain(\`:${offending + 1}\`)` — the delivered `at <source>:<line>` shape | The lone skipped hook is the total refusal `no-mappable-source` whose summary names `shell-construct` and the line in the new shape: assert `toContain(\`shell-construct\`)`, `toContain(\`at line ${offending + 1}\`)` and the hook path; the title and the declarative-twin arm stay | `TC-MIG-026` |

| P-35 | `tests/checks/doc-conformance.test.ts` (the GH-350-era ordinal pin) | Required phrase `the twenty-eighth prompt-required command family`, attached to install on the M1 page | Re-pin to `The provider family is the thirtieth prompt-required command family` on `doc/planning/oss-tooling/milestones/m1/commands/provider.md`; reduce the remaining list to ordinals (install 28th). The stale phrase becomes a stale arm | `TC-MIG-037` |

### 3.6 Mutation Controls (each key oracle has a mutant that fails by name)

| Oracle | Mutant that must fail | Failing case |
|---|---|---|
| One row per selected present source | Drop the skipped row; emit one aggregate row per kind; add a second `skipped[]` array | `TC-MIG-018` |
| A skip does not affect another source | Abort the run at the first skip; let the skip change sort order or dedup | `TC-MIG-016`, `TC-MIG-017` |
| Exit 0 only when clean | Let a partial verdict exit 0 | `TC-MIG-020` |
| A skip moves the run off 0 | Let a skipped source leave the exit at 0 | `TC-MIG-019` (skip line absent) and `TC-MIG-020` |
| No new exit literal | Write `return 1` in the command or the handler | `TC-MIG-036` |
| Reason set is nine with fixed scopes | Add a tenth reason; drop `no-mappable-source`; move a whole-run reason into a skip row | `TC-MIG-038`, `TC-MIG-039` |
| Byte edge at 262,144 | Admit 262,145 or refuse 262,144 | `TC-MIG-027` |
| No truncation | Truncate at the old 65,536 bound so the tail assignment does not map | `TC-MIG-027` |
| The hook's reason is its construct | Check size at 65,536 and report `oversized-source` | `TC-MIG-026` |
| No execution | Execute the command substitution so the canary exists; `source` the second file | `TC-MIG-028` |
| The structure scan is non-vacuous | Remove a forbidden needle from the scan | `TC-MIG-029` (planted control) |
| The credential scan is non-vacuous | Remove a canary from the scan set | `TC-MIG-030` (planted control) |
| `--file` containment | Accept `a/b.sh`; list the directory when `--file` is present | `TC-MIG-024`, `TC-MIG-023` |
| Determinism / single read | Read a source twice; let flag order change the output | `TC-MIG-034` |
| Delivered parity | Change the `provider` branch or a mapped target | `TC-MIG-035` |
| Guide procedure present | Delete a required phrase from a guide | `TC-MIG-033` (fail-by-name arm) |
| Help and reference agree | Update `help.ts` but not the M1 page, or vice versa | `TC-MIG-037` |
| Delivered reasons keep their meaning | Fire `no-mappable-source` for an empty selection, or treat an unlistable directory as absent files | `TC-MIG-040` |
| The mapping-stage literal is a disclosure | Raise a mapping-stage refusal for `ADOS_ZAI_QUOTA_DISABLED=yes`; skip the source; emit the literal | `TC-MIG-042` |
| A duplicate name is carried once | Let the later declaration overwrite the first, repeat the entry, or drop the second source's other names | `TC-MIG-043` |
| Every named file absent is not a run-level `no-source` | Fire `no-source` instead of `no-mappable-source` when `--file` named targets exist | `TC-MIG-025` |
| The count cap has two fixtures | Use one all-unmapped fixture for both the 64-source clean arm and the 65-source refusal arm | `TC-MIG-027` |
| Containment is the constructed path, not the target | Reject a symlink placed inside the directory, or let a `--file` value resolve to its target path or a `..` segment | `TC-MIG-024` |

## 4. Test Types and Layers

`bun:test` only, under `tests/**/*.test.ts`; fixtures are data modules and never named `*.test.ts`. No new framework, runner or suite family is introduced.

| Layer | Directory | Role in this plan | Commands |
|---|---|---|---|
| Behaviour (pure domain + composed CLI) | `tests/behaviour/` | The mixed directory, the skip matrix, the three verdicts, selection, cap edges, the hook shape, the execution canaries, the write path, output rendering, determinism, precedence, the evidence reproduction | `bun test tests/behaviour/provider-migrate.test.ts` |
| Checks (invariants) | `tests/checks/` | Credential canaries across every surface, doc-conformance phrases, evidence bounds and the size-first read | `bun test tests/checks/provider-migrate-cli.test.ts`, `bun test tests/checks/provider-migrate-secrets.test.ts`, `bun test tests/checks/provider-evidence-bounds.test.ts`, `bun test tests/checks/doc-conformance.test.ts` |
| Structure / contract | `tests/structure/` | Constant and reason-set equality, export inventories, the static capability scan, the identity row, the help/reference/registry pins | `bun test tests/structure/provider-contract.test.ts`, `bun test tests/structure/provider-policy-adoption-reference.test.ts`, `bun test tests/structure/provider-composition-absence.test.ts`, `bun test tests/structure/content-inventory.test.ts`, `bun test tests/structure/error-table.test.ts`, `bun test tests/structure/supervision-error-family.test.ts` |
| Golden | `tests/golden/` | The delivered-parity control and the new per-source clean/partial/refusal goldens | `bun test tests/golden/provider-migrate-golden.test.ts` |
| Static / diff | repo root | Whitespace and conflict-marker guard; changed-file naming review | `git diff --check` |
| Aggregate gate | repo root | The single pre-review entry point | `TMPDIR=$PWD/tmp/tmpdir pnpm check` |

Test types used: **Contract** (structure and checks), **Integration** (the composed CLI through `createConfigProgram` + `runCli` with injected facts, clock and store), **Regression** (the delivered golden, the identity row, the unchanged reasons, the delivered canary pattern), **E2E-equivalent** (full CLI invocation in process, no process spawn). No **Manual** case exists; no **Performance** case is re-baselined (the worst-case bound is asserted arithmetically by `TC-MIG-038`, not timed).

Case-to-layer assignment: behaviour — `TC-MIG-016`..`028` (except `018`'s structure arm, see below), `031`, `032`, `034`, `035` (golden), `039`, `040`, `041`, `042`, `043`; checks — `030`, `033`; structure — `029`, `036`, `037`, `038`; `018` is behaviour with a report-shape assertion. `TC-MIG-035` runs as a golden case and compares against the committed delivered control.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Layer | Priority | AC Coverage |
|---|---|---|---|---|---|
| TC-MIG-016 | Mixed directory: a dynamic profile costs no static one | Behaviour, Integration | `tests/behaviour` | Critical | AC-F1-1 |
| TC-MIG-017 | Removing the skip changes nothing else | Behaviour | `tests/behaviour` | Critical | AC-F1-2 |
| TC-MIG-018 | Exactly one verdict row per selected source | Contract, Behaviour | `tests/behaviour` | Critical | AC-F1-1, NFR-5, DM-2, DM-4 |
| TC-MIG-019 | Clean verdict: exit 0 and every source named | Behaviour, Integration | `tests/behaviour` | High | AC-F2-1, NFR-6 |
| TC-MIG-020 | Partial verdict: data at exit 1, no error identity | Behaviour, Integration | `tests/behaviour` | Critical | AC-F2-2, DM-7, NFR-6 |
| TC-MIG-021 | Total refusal, none admitted: `no-mappable-source` | Behaviour, Integration | `tests/behaviour` | Critical | AC-F2-3, DM-3, NFR-6 |
| TC-MIG-022 | Total refusal, all-unmapped: every admitted source and unmapped name is named | Behaviour | `tests/behaviour` | Critical | AC-F2-3, AC-NFR7-1, DM-3 |
| TC-MIG-023 | `--file` reads two of four and never lists the directory | Behaviour, Integration | `tests/behaviour` | Critical | AC-F3-1, DM-6, NFR-1, NFR-8 |
| TC-MIG-024 | Selection containment: a non-basename value and a placed symlink | Behaviour, Integration | `tests/behaviour` | Critical | AC-F3-2, DM-6, NFR-8 |
| TC-MIG-025 | Named absent and unreadable files skip by name; the hook is independent | Behaviour | `tests/behaviour` | High | AC-F3-3, AC-F2-3, DM-2, DM-6 |
| TC-MIG-026 | The shipped hook's shape is refused as a construct, never for size | Behaviour, Integration | `tests/behaviour` | Critical | AC-F4-1, DM-2, NFR-3 |
| TC-MIG-027 | Cap edges, the 65th source, and no bound flag | Behaviour, Integration | `tests/behaviour` | Critical | AC-F4-1, AC-F4-2, DM-1, NFR-3 |
| TC-MIG-028 | Execution canaries across all three verdicts | Behaviour, Contract | `tests/behaviour` | Critical | AC-F5-1, NFR-2 |
| TC-MIG-029 | The reader, parser and command hold no execution capability | Contract | `tests/structure` | Critical | AC-F5-1, NFR-2 |
| TC-MIG-030 | Credential canaries never reach any verdict surface | Contract, Checks | `tests/checks` | Critical | AC-F6-1, NFR-4 |
| TC-MIG-031 | `--write` on a partial verdict: header, exit 1, create-only | Behaviour, Integration | `tests/behaviour` | Critical | AC-F7-1, DM-5, NFR-6 |
| TC-MIG-032 | The verdict in the human stream and in `--json` | Behaviour, Integration | `tests/behaviour` | High | AC-F8-1, DM-4, NFR-5 |
| TC-MIG-033 | The guides carry the conversion and proof procedure | Contract, Checks | `tests/checks` | High | AC-F9-1 |
| TC-MIG-034 | Determinism across repeats, compositions and `--file` permutations | Behaviour, Contract | `tests/behaviour` | Critical | AC-NFR1-1, NFR-1 |
| TC-MIG-035 | Delivered clean-run parity and the recorded shape extension | Contract | `tests/golden` | Critical | AC-F2-1, AC-NFR7-1 |
| TC-MIG-036 | The identity, the nine reasons and the exit carrier are closed | Contract | `tests/structure` | Critical | AC-F2-2, AC-NFR7-1, DM-7, NFR-6 |
| TC-MIG-037 | Grammar, help and reference pages move together | Contract | `tests/structure` | High | AC-F3-1, AC-F3-2, DM-6 |
| TC-MIG-038 | Declared bounds, reasons and exports are pinned by name | Contract | `tests/structure` | Critical | AC-F4-2, AC-NFR7-1, DM-1, DM-3, NFR-7 |
| TC-MIG-039 | Skip-reason precedence is fixed | Behaviour | `tests/behaviour` | High | AC-F1-1, AC-F4-2, DM-3 |
| TC-MIG-040 | Selection failure and the empty set stay whole-run | Behaviour, Integration | `tests/behaviour` | High | AC-NFR7-1, DM-3 |
| TC-MIG-041 | Reference-host evidence: nine skipped, none admitted | Behaviour, Contract | `tests/behaviour` | High | AC-F2-3, NFR-5 |
| TC-MIG-042 | A non-mappable flag literal and a prototype-key derivation are disclosures, never a refusal | Behaviour, Integration | `tests/behaviour` | Critical | AC-F1-3, AC-F5-1, DM-3, DM-4, DM-8, NFR-2, NFR-5 |
| TC-MIG-043 | A name declared twice is carried once, from the first source | Behaviour, Contract | `tests/behaviour` | High | AC-NFR1-1, F-1, RSK-10 |

### 5.2 Scenario Details

#### TC-MIG-016 - Mixed directory: a dynamic profile costs no static one

**Scenario Type**: Happy Path (the ticket's AC1)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-2, AC-F1-1, DM-2, DM-4, NFR-5, NFR-6, DEC-1, DEC-13, RSK-1
**Test Type(s)**: Behaviour, Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts` (new `describe("GH-375 TC-MIG-016 …")`), fixture `tests/fixtures/provider/migrate/mixed-directory.ts`
**Tags**: @backend, @integration, @provider, @migration

**Preconditions**:
- A scratch tree under `tmp/tmpdir` with a repo containing `.git`, a scratch home, and a profiles directory. The injected `homeDirectory` is the scratch home; no real home is read.
- Four synthetic profile files with **disjoint** declared names: one dynamic file whose first offending construct is on line 11 (a bare `$` reference in an assignment, preceded by ten lines of comments and blank lines, so the line number is stable), and three static files entirely `NAME=value` or `export NAME=value` with recognised names that map.
- The hook path does not exist.
- Three fixtures share the **same three static files** (same basenames, same bytes) and differ only in the dynamic file's basename, so it sorts first (`a-dynamic.sh`), middle (`m-dynamic.sh`) and last (`z-dynamic.sh`) against the static names.
- The comparison normalises each variant's dynamic basename to `<dynamic>` in the captured surfaces, so "byte-identical" is a claim about everything except the one path the AC itself varies (OQ-T7). Without that normalisation the path necessarily differs and a literal byte comparison would be false.

**Steps**:
1. For each of the three variants run `provider migrate legacy --profiles-dir <dir> --hook <absent-path> --json` through `createConfigProgram` + `runCli`.
2. Parse `data.proposal`, `data.report`, `error` and the exit code; normalise the scratch root to `<root>` and the variant's dynamic basename to `<dynamic>`.
3. Compare the mapped arrays (`name` and `target`, in order), the normalised skipped row, the absent hook row, the `sources[]` rows and normalised stdout bytes across the three variants.
4. Run one variant without `--json` and capture stderr; count the lines that begin `migrate skipped:` and compare them with the other variants' human runs.

**Expected Outcome**:
- Every variant exits exactly `1`, carries `data.proposal` and `data.report`, and raises no `error` identity.
- Every static file is a row with `state: "read"` and its path; each of its recognised names appears in `mapped` with its delivered target.
- The dynamic file is exactly one row with `state: "skipped"`, `reason: "dynamic-value"`, `line: 11`, and its path; it contributes no `mapped` entry and no other member of any surface contains a line of its text (assert a unique marker planted on its line 12 is absent everywhere).
- The hook is exactly one row with `state: "absent"` and its path.
- **Counting, not `toContain`:** the stderr lines that start with `migrate skipped:` number exactly `1`, and that line names the dynamic path (`<dynamic>` after normalisation), `dynamic-value` and `11`.
- The mapped arrays, the normalised skipped row and the normalised stdout are **byte-identical** across first/middle/last.

**Postconditions**:
- The scratch tree is removed in `finally`; nothing was written.

**Notes / Clarifications**:
- Negative/mutation control: a per-run refusal implementation returns an `error` envelope and no `data`, failing the first assertion; an implementation that drops the skipped row fails the row-count assertion in `TC-MIG-018`; one that maps the dynamic file's pre-line-11 assignments changes the mapped set and fails against the control in `TC-MIG-017`.
- The static names are disjoint from any name the dynamic file declares, so the "position changes nothing" claim is exact rather than approximately true.

#### TC-MIG-017 - Removing the skip changes nothing else

**Scenario Type**: Corner Case (the control for AC-F1-2)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, NFR-5, RSK-1
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`, fixture `tests/fixtures/provider/migrate/mixed-directory.ts`
**Tags**: @backend, @provider, @migration

**Preconditions**:
- Two admitted static sources (`b.sh`, `c.sh`) declaring disjoint names, one skipped source (`a.sh`), no hook.
- A **control** tree that is byte-identical except that `a.sh` is absent.
- Two skip-reason variants of the skipped file: a dynamic value at line 11 and a `source` line at line 11 (`shell-construct`).

**Steps**:
1. Run the mixed tree, the control tree, and the two reason variants, all with `--json`.
2. Compare the `mapped` arrays (name and target, in order), the `unmapped` arrays, and the `provider` branch of each proposal, entry by entry.
3. Repeat the mixed run with the skipped file first, middle and last in sorted order.

**Expected Outcome**:
- The `mapped` and `unmapped` arrays are identical across the mixed tree, the control tree and both reason variants; every name and target is equal, not merely set-equal.
- The `provider` branch of the proposal is identical.
- Only the skipped row's `reason` differs between the two reason variants; its `path` and `state` do not.
- Every arm exits `1` except the control (which exits `0`), and the control's mapped set is the same (the AC's precise claim).

**Notes / Clarifications**:
- Negative/mutation control: an implementation that aborts the run at the first skip has no `mapped` array to compare and fails; one that lets a skip change another source's mapped entry or target fails. (First-declaration deduplication between two admitted sources is `TC-MIG-043`'s case, not this one.)
- The control's exit is `0` because it is clean; that difference is declared, not asserted away.

#### TC-MIG-018 - Exactly one verdict row per selected source

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-2, DM-4, NFR-5, AC-F2-3, RSK-1
**Test Type(s)**: Contract, Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`
**Tags**: @backend, @provider, @migration

**Preconditions**:
- Three trees: (a) four profile files and an absent hook (5 rows: 4 present profiles + 1 absent kind); (b) one profile file and a present static hook (2 rows: 1 profile + 1 hook); (c) no profiles and no hook (the `no-source` arm, for the disjoint-union check only).

**Steps**:
1. Run each tree with `--json` (for (c) accept the refusal envelope and assert no report).
2. For (a) and (b): collect `report.sources`; assert `rows.length` equals **present selected sources + absent kinds** (exactly `5` for (a), `2` for (b)); assert the multiset of `path` values has no duplicate; assert each selected present source appears exactly once; assert `state: "read"` rows + `state: "skipped"` rows + `state: "absent"` rows equals `rows.length` with no row outside the three; assert the order is sorted profile paths then the hook.
3. Assert the derived counts agree by counting, not by a tautology: the number of `state: "skipped"` rows equals the number of skipped files in the fixture; the number of `state: "absent"` rows equals the number of absent kinds; `mapped.length` equals the number of mapped names; `unmapped.length` equals the disclosed names; every `skipped` row has a `reason` and every `read` row has `bytes`; every non-skipped row has no `reason` member.
4. Assert the report object has exactly `sources`, `mapped`, `unmapped` and (with `--write`) `writtenPath` as its top-level keys, with no `skipped[]` key and no source-state value outside `read`/`absent`/`skipped`.

**Expected Outcome**:
- Every assertion holds for both trees; tree (c) yields `provider.migrate.refused` with `no-source` and no `data.report`.
- No selected source is missing and no row is duplicated; the union is disjoint and the row count equals the selected set plus absent kinds; the skipped-row count equals the fixture's skipped-file count.

**Notes / Clarifications**:
- Negative/mutation control: a second `skipped[]` array, an aggregate per-kind row, a dropped row (row count short), a duplicated row, a `reason` on a `read` row, or a `state` value outside the closed three fails by name. The partition is asserted by the three disjoint counts and the total, not by `state !== "absent"`.

#### TC-MIG-019 - Clean verdict: exit 0 and every source named

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-8, AC-F2-1, AC-NFR7-1, DM-4, DM-7, NFR-6, NFR-7
**Test Type(s)**: Behaviour, Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`
**Tags**: @backend, @integration, @provider

**Preconditions**:
- Two static profile files that map at least one name, no hook; and a second tree with a static hook (the "or a static hook" arm).

**Steps**:
1. Run both trees humanly and with `--json`.
2. Inspect the exit, `error`, `data.report.sources`, the proposal header and stderr.
3. Assert no source is skipped and no `migrate skipped:` line exists.

**Expected Outcome**:
- Exit `0` in both arms; `error` undefined; `data.proposal` and `data.report` present.
- Every row is `state: "read"`; no `skipped` row and no `migrate skipped:` line.
- `# sources read:` names each admitted **file** individually (not its directory); `# sources absent:` names the hook (or is absent when the hook is present); `migrate sources:` names each source with its state and byte count.
- At least one name is mapped; the proposal is the delivered `delivery.config.v1` shape.

**Notes / Clarifications**:
- Negative/mutation control: any skip row, any `migrate skipped:` line, an aggregate directory row, or an error identity fails. The delivered-mapping equality is `TC-MIG-035`, not this case.

#### TC-MIG-020 - Partial verdict: data at exit 1, no error identity

**Scenario Type**: Happy Path (the ticket's "exit code declaring the partial result")
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-2, DM-7, NFR-6, TDR-0005, DEC-2, RSK-3
**Test Type(s)**: Behaviour, Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`
**Tags**: @backend, @integration, @provider

**Preconditions**:
- The mixed fixture: at least one admitted and at least one skipped source, hook absent.
- A clean fixture over the same admitted files with the skipped file removed (the exit-0 control).

**Steps**:
1. Run the mixed fixture with `--json` and humanly; run the clean fixture with `--json`.
2. Assert the exit codes, the presence of `data.proposal`/`data.report`, and the absence of `error`.
3. Assert the summary (stderr) names the mapped count, the admitted-source count, and each skipped source with its reason and line.
4. Assert the human and machine runs describe the same skip.

**Expected Outcome**:
- Mixed: exit exactly `1`; `data.proposal` and `data.report` present; `error` undefined; no error code anywhere in the envelope; the summary carries the mapped count and every skip.
- Clean: exit `0`, proving the difference is the skip and not the fixture.
- The envelope's `data` is not empty and the run is not projected as a failure class other than `user-validation` (asserted at the surface by `TC-MIG-036`).

**Notes / Clarifications**:
- Negative/mutation control: a partial run that exits `0` fails; one that returns an `error` envelope (the delivered whole-run refusal) fails; a new `exitCode = 1` literal in the command or handler fails `TC-MIG-036`.

#### TC-MIG-021 - Total refusal, none admitted: `no-mappable-source`

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-3, DM-3, DM-7, NFR-6, DEC-3, RSK-5
**Test Type(s)**: Behaviour, Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`
**Tags**: @backend, @integration, @provider, @security

**Preconditions**:
- A profiles directory containing only sources that cannot be admitted: one dynamic, one `shell-construct`, and (in a second arm) one unreadable; hook absent.
- A repo with a writable checkout and no target document; a tree snapshot helper over repo and home.

**Steps**:
1. Snapshot the repo tree and the scratch home; assert no `.jaiship` directory exists.
2. Run `provider migrate legacy --json`, and separately `--write --json`.
3. Inspect stdout, the envelope, the summary and the exit code; re-snapshot the trees.

**Expected Outcome**:
- Exit `1`; `error.code === "provider.migrate.refused"`; the summary contains `no-mappable-source`, the selected-source count, and one `<path>: <reason>[ at line <n>]` entry per skipped source.
- No proposal is emitted: human stdout carries no proposal and the single summary is on the diagnostic stream; `--json` stdout carries the error envelope and never `data.proposal` or any other `data` member.
- Nothing is written: the tree snapshots are equal and no target directory exists after `--write`.
- Every recorded read is inside the scratch root.

**Notes / Clarifications**:
- Negative/mutation control: emitting any proposal, a `data` object, or a written file fails. A run that reports `no-mappable-source` while omitting one skipped path fails by path. The all-unmapped arm is `TC-MIG-022`.

#### TC-MIG-022 - Total refusal, all-unmapped: every admitted source and unmapped name is named

**Scenario Type**: Negative + Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-2, AC-F2-3, AC-NFR7-1, DM-3, DM-4, DEC-3, RSK-5
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`
**Tags**: @backend, @provider

**Preconditions**:
- Arm A: a directory with one admitted source whose recognised names are all unmappable (no mappable literal, e.g. `ADOS_HOOK_AGENT=pm` and `OC_ADOS_AGENT_X_MODEL=<literal>` with no profile literal), no skip, no hook.
- Arm B: two admitted sources, both all-unmapped, plus one skipped source (so the summary must name each admitted source, each of its unmapped names, and the skip).
- Arm C (**zero-assignment arm**): an admitted source `empty.sh` whose content is comments and blank lines only (no assignment) beside one all-unmapped source `unmapped.sh`; nothing maps, so the run is the refusal.
- Neither fixture carries the mapping-table flag, so DEC-11 does not apply here (that behaviour is `TC-MIG-042`).

**Steps**:
1. Run A with `--json` and humanly; run B and C with `--json` and humanly.
2. Parse the diagnostic stream's single refusal summary; assert the identity, the reason, every admitted source path and every unmapped name it declared.
3. For C, assert the summary names `empty.sh` explicitly (for example `<path>: declares no mappable name`) and that the detail has no empty path, no `; ;`, no `;  ` and no trailing `; `.
4. Assert the absence of a proposal and of any `data` member; snapshot the tree.

**Expected Outcome**:
- A and B: exit `1`; `provider.migrate.refused`; `no-mappable-source`.
- The summary names each admitted source by path and each of its unmapped names by name — names only, never a value, none truncated — and in B every skipped source with its reason and line.
- C: exit `1`; `no-mappable-source`; `empty.sh` is **not** silently omitted — the summary carries its path with a zero-assignment statement — and the detail is well formed: no dangling separator, no empty path, no double separator; the summary does not end with `; `.
- No proposal: human stdout carries no proposal and the single summary is on the diagnostic stream; `--json` stdout carries the error envelope and never `data.proposal` or any other `data` member.
- Nothing is written; no target directory exists.

**Notes / Clarifications**:
- This case reverses the delivered `TC-MIG-007` expectation (a five-unmapped file used to exit 0); the reversal is DEC-3's. The by-name disclosure replaces the earlier count-only summary (spec v1.1; retained in v1.3). It is also the replay arm AC-NFR7-1 names: the delivered exit-0 all-unmapped run is now `no-mappable-source` at exit 1 (§8.5, NFR-7, TDR-0087 Negative Outcomes).
- Arm C is the F-11 oracle: an admitted source with no assignments must not produce `...; ` with a missing path.
- Negative/mutation control: a summary that reports only a count, omits one admitted source or one unmapped name, emits a value, or leaves a dangling/empty separator fails by name. The disclosure of a recognised-but-non-mappable flag is `TC-MIG-042`, not this case.

#### TC-MIG-023 - `--file` reads two of four and never lists the directory

**Scenario Type**: Happy Path (selection)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, DM-6, NFR-1, NFR-8, DEC-4, RSK-4
**Test Type(s)**: Behaviour, Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`, fixture `tests/fixtures/provider/migrate/selection.ts`
**Tags**: @backend, @integration, @provider

**Preconditions**:
- A directory with four static profiles `a.sh`..`d.sh` declaring distinct names; hook absent.
- A **control** directory containing only `b.sh` and `d.sh` with the same bytes.
- The injected fact source records `reads`, `lists` and `exists` per path.

**Steps**:
1. Run `--file b.sh --file d.sh --json`; capture the report, the mapped set and the journal.
2. Run the control directory with no `--file`.
3. Run `--file d.sh --file b.sh --file d.sh --json` (reordered and repeated).
4. Assert containment: every read path is a member of `{<dir>/b.sh, <dir>/d.sh}` plus the hook path probe.

**Expected Outcome**:
- Exit `0`; `lists` is empty (the directory is never listed); `b.sh` and `d.sh` are each read exactly once; `a.sh` and `c.sh` are never read nor probed as content.
- `report.sources` has exactly two profile rows plus the hook absent row; the mapped set equals the control's (`name` and `target`, in order).
- The reordered/repeated run is byte-identical to the first and reads each file once.

**Notes / Clarifications**:
- Negative/mutation control: any directory listing fails; reading a third file fails; an order-dependent output fails. A value naming the hook basename is exercised in `TC-MIG-024` to prove `--file` never selects the hook.

#### TC-MIG-024 - Selection containment: a non-basename value and a placed symlink

**Scenario Type**: Negative (selection containment)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, F-8, AC-F3-2, DM-6, NFR-8, OQ-3, DEC-10, RSK-4
**Test Type(s)**: Behaviour, Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`
**Tags**: @backend, @integration, @provider, @security

**Preconditions**:
- A populated profiles directory (so an accepted value *would* read something) and a static hook.
- A journal that records `reads`, `lists`, and every `exists` probe with its path.
- A symlink at `<profilesDir>/linked.sh` whose target lives outside the directory (at `<scratch>/elsewhere/linked.sh`) and declares `ADOS_ZAI_PEAK_START_UTC=21600`, to pin NFR-8's "the directory's own symlinks are followed as the operator placed them" (A-6). No other profile in the populated directory declares `ADOS_ZAI_PEAK_START_UTC`, so F-1's first-declaration rule cannot decide which literal lands.
- **Harness:** arms 5–7 run on the **real scratch filesystem** under `tmp/tmpdir` (a real `symlinkSync` inside the materialised profiles directory) through the delivered counting wrapper over the node facts (`exists`/`size`/`readText`/`readDirectory`). The in-memory fixture entries cannot express a symlink, so they are not used for these arms (§6.2).

**Steps**:
1. For each of `../x.sh`, `a/b.sh`, `/tmp/x.sh`, `foo` run `provider migrate legacy --file <value> --json`.
2. Assert the exit, the error code and the summary equals the pinned message: `migrate legacy --file takes a bare .sh basename; a separator, ".." or an absolute path is refused`.
3. Assert zero `reads`, zero `lists`, and zero `exists` probes whose path is inside the profiles directory.
4. In a separate arm, pass `--file pre-opencode-iteration.sh` with a static hook and prove the hook is still read only from `--hook`/its default (the named value selects a profile, never the hook).
5. **Symlink, discovered:** run with no `--file`; the symlink is a `.sh` entry, so it is discovered and read.
6. **Symlink, named:** run `--file linked.sh`; the constructed path is `<profilesDir>/linked.sh`.
7. **Symlink, syntactic containment:** run `--file ../elsewhere/linked.sh`, `--file sub/linked.sh` and the absolute target path; each is an invocation refusal.

**Expected Outcome**:
- Every non-basename value exits `1` with `input.value.rejected` and the pinned message; no source is selected; stdout carries no proposal; nothing is written.
- The journal shows no filesystem operation caused by the value.
- The hook-basename arm reads the named profile path and the hook path, not the hook under the profile name.
- Symlink arms 5 and 6: exit `0`; the read is journaled exactly once at the **constructed** path `<profilesDir>/linked.sh`; the target's content is what was read, so `report.mapped` carries the `{name: "ADOS_ZAI_PEAK_START_UTC", target: "<delivered target>"}` entry and the proposal carries `startSecondsOfDay: 21600`; `lists` is empty in arm 6. The containment claim is about the constructed path, never the symlink target (NFR-8, A-6), so a target outside the directory is followed as placed.
- Symlink arm 7: each value is refused syntactically with zero `reads`, zero `lists` and zero `exists` probes; a bare basename cannot synthesize a `..` or a separator segment, and the declared directory is the only read root.

**Notes / Clarifications**:
- Negative/mutation control: accepting `a/b.sh` or reading any path fails; classifying the value as a skip (which would need a lookup) fails the zero-operation assertion; resolving a symlink by rejecting it (or by reporting its target as the constructed path) fails arms 5 and 6; a value that escapes via `..` fails arm 7.
- The symlink arm is the case TDR-0087 C-5 names ("a symlink inside the declared directory resolves as placed") and the property spec NFR-8 and A-6 state; it is deliberate that the target is outside the directory while the constructed path is inside. It is also deliberately non-vacuous: a reader that rejects symlinks (for example an `lstat` regular-file check) fails arm 5 or 6 because the real symlink is not an alias the recorder can fake.
- The oracle is split as finding 31 requires: `mapped` entries are `{name, target}`, so the name/target pair is asserted on the report and the literal `21600` on the proposal branch.

#### TC-MIG-025 - Named absent and unreadable files skip by name; the hook is independent

**Scenario Type**: Corner Case (the per-source skip on the selection path)
**Impact Level**: High
**Priority**: High
**Related IDs**: F-3, AC-F3-3, AC-F2-3, DM-2, DM-6, OQ-2, DEC-9, RSK-12
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`
**Tags**: @backend, @provider

**Preconditions**:
- `present.sh` (static, maps), `absent.sh` (no such file), `unreadable.sh` (exists but `readText` throws, or is a directory); a static hook at its default path.
- An existing profiles directory that holds neither `absent.sh` nor `unreadable.sh`, for the every-named-file-absent arm.
- A second composition whose invoking identity declares no prior configuration directory, so no default directory resolves.
- Arms 3–5 pass `--hook <absent-path>`, so no hook source is selected; the hook's `absent` classification is observable only on the data-bearing arms 1–2, where a report exists.
- Arm 6 reuses the no-prior-identity composition with `--file a.sh` and a **static hook passed by `--hook <path>`** that maps a name; the skipped file and the admitted hook make a **partial** verdict with data.

**Steps**:
1. Run `--file present.sh --file absent.sh --file unreadable.sh --json`.
2. Run the same with `--hook <absent-path>`.
3. Run with `--profiles-dir <nonexistent>` and the same three `--file` values plus `--hook <absent-path>` (the declared directory does not exist, so the names resolve under it and are absent).
4. Run the no-prior-identity composition with the three named files and `--hook <absent-path>`.
5. Run `--file absent.sh --file missing.sh --hook <absent-path>` against the existing directory (every named target absent; the hook absent).
6. Run the no-prior-identity composition with `--file a.sh` and the static hook by `--hook <path>`; capture stderr and `data`.

**Expected Outcome**:
- Arm 1: exit `1`; `present.sh` `state: read` and mapped; `absent.sh` `state: skipped`, `reason: "no-source"`, **no `line` member**; `unreadable.sh` `state: skipped`, `reason: "unreadable-source"`, no `line`; neither skip aborts the others; the hook is read and admitted.
- Arm 2: the hook row is `absent`; the three named-file rows and the mapped set are otherwise identical.
- Arm 3: each named file is skipped `no-source` at its **resolved path under the declared directory** (`<nonexistent>/<name>`), and the run is the total refusal `no-mappable-source` (never the run-level `no-source`): the single summary names each resolved path with `no-source`, and no `data.report` exists to read a row from. No read occurs outside the scratch root; no hook is selected (precondition).
- Arm 4: each named file is skipped `no-source` under its **bare basename** (no directory can be constructed), the mention of the missing directory declaration rides **inside the single refusal summary** (AC-F8-1 permits no report line family beside the single summary), and the total refusal's summary names each basename. Arm 4 is the only arm with the bare-basename shape; arm 3 keeps the declared-directory path shape; no hook is selected (precondition).
- Arm 5: the selected set is **non-empty** (two named sources; no hook is selected by precondition), nothing is admitted, and the run is the total refusal `no-mappable-source` — **not** the run-level `no-source` — whose summary names `absent.sh` and `missing.sh` with `no-source` each, no proposal is emitted, and nothing is written. The error identity is `provider.migrate.refused`, and Appendix A's whole-run `no-source` row (an empty selected set) is not the firing row.
- Arm 6: exit `1` (partial, data present); `a.sh` is `state: skipped` with `no-source`, the hook is `state: read` and mapped, and the **missing-directory notice** (`the legacy profiles directory is not declared; pass --profiles-dir or declare a prior identity`) appears on the diagnostic stream or in the skip summary **on the partial path**, not only in a total refusal; no run-level refusal and no `no-mappable-source`.

**Notes / Clarifications**:
- Arm 6 is the partial-verdict notice arm F-7 names: the notice is a declared, content-free string and must survive whenever no profiles directory resolves, including when an admitted hook makes the verdict partial.
- Arms 3, 4 and 5 are total refusals, so their skips are read from the single summary (no `data.report`); arms 1 and 2 are partial and read the rows from `data.report`.
- Negative/mutation control: an absent file ending the run fails; an unreadable path treated as absent fails on the reason; a `line` member on a non-grammar reason fails (a `line: 0` or `null` is not permitted); arm 5 firing `no-source` instead of `no-mappable-source` fails; arm 3 emitting a bare basename (or arm 4 a declared-directory path) fails the path-shape assertion.
- A total refusal has no report, so arms 3–5 read their skips from the single summary; the hook's `absent` row is asserted only on arm 2, the one refusal-adjacent arm that carries data.
- Arm 5 is the reason-classification case the DoR gate found missing (spec F-2, Appendix A): a `--file` selection that produces only absent sources is not an empty selection.

#### TC-MIG-026 - The shipped hook's shape is refused as a construct, never for size

**Scenario Type**: Edge Case (the ticket's AC2)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, F-9, AC-F4-1, DM-1, DM-2, NFR-3, A-2, A-5, RSK-11
**Test Type(s)**: Behaviour, Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`, fixture `tests/fixtures/provider/migrate/hook-shape.ts`
**Tags**: @backend, @integration, @provider, @security

**Preconditions**:
- A data module that builds the measured shape deterministically: exactly **75,217 bytes**, exactly **1,672 lines**, first offending construct at **line 133** (a `source`/conditional statement outside the grammar), with a unique synthetic marker on line 133, a credential-shaped name on a line the grammar admits, and padding of comments and static assignments elsewhere.
- A declarative twin with line 133 replaced by a valid static assignment (same surrounding shape).
- A purely static fixture of ~200,000 bytes (under the byte cap) used to prove the cap is not the discriminator.

**Steps**:
1. Materialise the fixtures and assert `Buffer.byteLength(text) === 75217` and line count `1672` **before** running.
2. Run each as `--hook <path> --json` with the profiles directory absent, so each is a lone selected source.
3. Scan stdout, stderr, the error envelope/summary, `data.report` when a verdict carries data, the proposal header and the written document for the marker and for any line of the fixture.
4. Assert the fact source recorded exactly one read of the hook and that the parser reached line 133 (the single refusal summary carries it).

**Expected Outcome**:
- Hook shape: exit `1`; `provider.migrate.refused`; `no-mappable-source`; the **single summary** contains the hook path, `shell-construct` and `at line 133`, and contains neither `oversized-source` nor `262144`. No `data.report` exists and no report row is expected (a total refusal emits no `data`).
- Declarative twin: exit `0` and admitted — the reason was the construct.
- Static 200,000-byte fixture: admitted (it declares a mapping name), proving the cap admits a large static file.
- Zero occurrences of the marker or any fixture line in any surface; the file is read whole once (no truncation).

**Notes / Clarifications**:
- The hook shape alone is a total refusal, so the skip is asserted from the summary, never a `state: skipped` report row (P-34, P-8).
- Negative/mutation control: a size check at the old 65,536 bound yields `oversized-source` and fails; a truncation at 65,536 leaves the marker absent by luck, so the twin arm plus the "parser reached line 133" assertion is the discriminator.
- The repository's shipped example hook (`scripts/hooks/pre-opencode-iteration-zai.sh`, 13,681 bytes) stays a delivered control in `TC-MIG-013`; it is not the measured shape.

#### TC-MIG-027 - Cap edges, the 65th source, and no bound flag

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, AC-F4-2, DM-1, NFR-3, A-5, RSK-6, DEC-5
**Test Type(s)**: Behaviour, Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`, fixture `tests/fixtures/provider/migrate/bounds.ts`
**Tags**: @backend, @provider, @security

**Preconditions**:
- Byte-edge files of exactly 262,143, 262,144 and 262,145 bytes, each carrying a unique marker in its padding and a valid mapped assignment on its **last** line; line-edge files of 1,999, 2,000 and 2,001 lines (the 2,001-line file also carries a marker past the cap). Each is run alone.
- **Count fixture A — clean, 64 sources.** `bounds.ts` writes `p000.sh`..`p063.sh`, all within both caps: `p000.sh` declares `ADOS_ZAI_PEAK_START_UTC=21600`; `p001.sh`..`p063.sh` each declare `ADOS_ZAI_MAX_SLEEP_LOOPS=12` (the repeated name deduplicates to one mapped entry, per F-1). No hook. Every source maps at least one name, so the run is clean.
- **Count fixture B — total refusal, 65 sources.** `p000.sh`..`p064.sh`, each declaring only `ADOS_HOOK_AGENT=pm` (a recognised name with no target, so it is disclosed `unmapped`): the first 64 are admitted and map nothing; the 65th is selected beyond the count cap. No hook.
- **Count fixture C — 64 sources plus a static hook.** Fixture A's 64 files plus a static hook declaring `ADOS_ZAI_BUFFER_SECONDS=7200`; the hook is the 65th selected source.
- **Count fixture D — the 65 unmapped sources plus a static hook.** Fixture B's 65 files plus the same static hook; the hook is the 66th selected source.
- **Partial over-cap fixtures E — each beside a mapped source.** `map.sh` declares `ADOS_ZAI_PEAK_START_UTC=21600` and maps; E1 adds `bytes.sh` of 262,145 bytes, E2 adds `lines.sh` of 2,001 lines, E3 is fixture A's 64 `p*.sh` plus a 29-byte static hook as the 65th selected source. Each is a partial verdict at exit 1 with data.
- A journal exposing `size` (declared) separately from `readText`.

**Steps**:
1. Run each byte-edge and line-edge file alone (`--json`); for the admitted edges assert the last-line assignment is in `mapped`.
2. Run fixtures A, B, C and D with `--json`.
3. Run E1, E2 and E3 humanly and with `--json`; run E1 once more with `--write --json` and read the written document.
4. Run `--max-bytes 999`, `--hook-max-bytes 999`, `--source-max-bytes 999`, `--file-size 1` and assert the invocation refusal identity, the message naming the rejected flag, and **zero reads and zero listings**.
5. Scan every surface for the padding markers.

**Expected Outcome**:
- 262,143 and 262,144: admitted (exit `0`; the last-line assignment maps — no truncation). 262,145: a skip entry `oversized-source` whose `summary` is `is 262145 bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144`.
- 1,999 and 2,000: admitted; 2,001: `oversized-source` with `summary` `is 2001 lines; PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000`.
- **A (64 sources): exit `0`; every source is `state: read`; no skip; the mapped set carries `ADOS_ZAI_PEAK_START_UTC` and one deduplicated `ADOS_ZAI_MAX_SLEEP_LOOPS`.** A 64-source directory that maps nothing is not this arm (it is B's shape at 64 and would refuse).
- **B (65 sources): exit `1`; `provider.migrate.refused`; `no-mappable-source`; no proposal and no `data`.** The single summary names the 64 admitted sources and their unmapped name, and names the 65th source as skipped `oversized-source` with `PROVIDER_MIGRATE_MAX_SOURCES = 64`; the 65th path is **absent from `reads`**; nothing is written.
- **C (64 + hook): exit `1` (partial, data present); the 64 are `state: read` and map; the hook is a skip entry `oversized-source` naming `PROVIDER_MIGRATE_MAX_SOURCES = 64` in `data.report` and its path is absent from `reads`.**
- **D (65 + hook): exit `1`; `no-mappable-source`; the summary names the 64 admitted sources and their unmapped name, and names the 65th profile and the hook, each skipped `oversized-source` naming the count bound; neither skipped path is read; nothing is written.**
- **E1 (partial, 262,145 bytes): exit `1` with data; the skip row is `state: skipped`, `reason: oversized-source`, `summary: "is 262145 bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144"`.** That exact summary appears on the `migrate skipped:` line, in the partial summary, in the `# sources skipped:` header, in the `--json` `data.report.sources[]` row, and in the written header produced by the `--write` run (the written document equals `data.proposal`). E1 carries the written-header arm.
- **E2 (partial, 2,001 lines): the four non-written surfaces carry `is 2001 lines; PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000`** (`migrate skipped:` line, partial summary, `# sources skipped:` header, `--json` row); the written header is covered by E1's `--write` arm and by `TC-MIG-031`.
- **E3 (partial, 65th selected source): exit `1` with data; the 64 are `state: read` and map; the hook skip carries `summary: "declares more than PROVIDER_MIGRATE_MAX_SOURCES = 64"` on the same four non-written surfaces, and its path is absent from `reads`;** the written header is E1's and `TC-MIG-031`'s.
- Every bound-shaped flag is the parser's `fallback.invocation`, the message names the rejected flag (e.g. `--max-bytes`), the journal records **zero reads and zero listings**, and no migration verdict is produced. A grammar that accepted `--max-bytes` would fail the code/message/journal assertions, not merely an exit-1 check.
- No padding marker appears in any surface.

**Notes / Clarifications**:
- The two count arms use **different fixtures on purpose**: exit 0 requires at least one mapped name (DEC-3, F-2), so the 64-source clean arm must map and the 65-source refusal arm must map nothing. A single all-unmapped fixture cannot serve both.
- The over-cap skip names its declared bound on **both** verdicts (spec v1.3): the `summary` member is the carrier (DM-2), and `TC-MIG-032`/`TC-MIG-031` assert it on the diagnostic line, partial summary, header and written header; this case owns the partial/count-specific arms. E1 carries the written-document equality; E2/E3 assert the four non-written surfaces and rely on the shared rendering plus `TC-MIG-031` for the written header.
- Re-pinned goldens: `tests/fixtures/provider/golden/migrate-partial-proposal.txt` and `migrate-partial-report.txt` change because the partial fixture's header and skip rows gain `: <summary>`; `migrate-refusal.txt` changes only if its fixture contains a cap skip. The delivered `migrate-{proposal,report}.txt` control pair is untouched.
- Negative/mutation control: an off-by-one (262,145 admitted or 262,144 refused) fails; truncation fails the last-line-mapping arm; a 65th source read fails the `reads` assertion; a 64-source clean arm that refuses fails; a 65-source refusal arm that exits 0 fails; a partial arm that omits the `summary` from any of the five surfaces fails by surface; a bound flag accepted (or answered by a migration verdict rather than `fallback.invocation`) fails.
- Selection order for the count is profiles in sorted path order, then the hook (F-3, §23); the two hook arms pin that interpretation.

#### TC-MIG-028 - Execution canaries across all three verdicts

**Scenario Type**: Negative (the injection fixture)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, NFR-2, DEC-6, C-2 (TDR-0087)
**Test Type(s)**: Behaviour, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`, fixture `tests/fixtures/provider/migrate/canary-execution.ts`
**Tags**: @backend, @provider, @security

**Preconditions**:
- A hostile source holding, on distinct lines: a command substitution `$(touch <canary>-substitution)`, a backtick command, a `source <recording-file>`, an `eval "touch <canary>-eval"`, a conditional, and a redirect; the `recording-file` exists and is a valid legacy source (so a `source` that were followed would read it).
- Three compositions: skipped only (total refusal), skipped plus admitted static (partial), and clean (the hostile file removed as a control), with the hook absent.

**Steps**:
1. Run each composition with `--json`.
2. After each, assert the canaries do not exist and `recording-file` is not in `reads`.
3. Assert the journal contains only paths inside the declared set.
4. Run the delivered positive control: `bash -c 'touch <canary>-control'` and assert the control file exists.

**Expected Outcome**:
- No canary (`-substitution`, `-backtick`, `-eval`, `-redirect`) is ever created, in any of the three verdicts.
- `recording-file` is never read and never `exists`-probed as a resolved source.
- The positive control creates its file, so absence means "not executed", not "not looked for".
- The skipped row carries the grammar reason and line; nothing from the lines is emitted.

**Notes / Clarifications**:
- Negative/mutation control: an implementation that evaluates the substitution creates the canary and fails; one that follows `source` reads `recording-file` and fails.
- Environment reads are proven structurally by `TC-MIG-029`; this case proves the side effects. No child process is spawned by the migration (the only spawn is the declared positive control).

#### TC-MIG-029 - The reader, parser and command hold no execution capability

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, NFR-2, C-2 (TDR-0087), ADR-0007 C-2, TDR-0019
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-composition-absence.test.ts` (extends `TC-MIG-004`)
**Tags**: @backend, @structure, @security

**Preconditions**:
- Source readers for `packages/core/src/provider/migrate.ts`, `packages/adapters/src/file/provider-migrate-source.ts` and `packages/cli/src/commands/provider.ts`.

**Steps**:
1. Scan each module for the declared **execution-capability** needle set: `child_process`, `Bun.$`, `Bun.spawn`, `spawn(`, `execFile`, `new Function`, `eval(`, `node:vm`, `process.env`, `fetch(`, `node:http`, `node:net`.
2. Assert the migrate module imports only the contracts subpath and no ambient capability.
3. Run the planted-control arm: a synthetic source containing one form of each needle class; assert every planted form is reported.
4. Assert the declared allowance: the reader may contain the hook's path literal and `PROVIDER_MIGRATE_MAX_SOURCES`; the command may contain the pinned messages; the I/O set (`node:fs`) is not part of this scan because the module composes through injected facts.

**Expected Outcome**:
- Zero execution-capability hits in all three modules.
- The planted control reports each planted form, so a needle removed from the scanner fails rather than passes.
- The migrate module still declares `PROVIDER_MIGRATE_SOURCE_MAX_BYTES` and `PROVIDER_MIGRATE_SOURCE_MAX_LINES` (the bound is enforced there), and the reader declares `PROVIDER_MIGRATE_MAX_SOURCES`.

**Notes / Clarifications**:
- Negative/mutation control: deleting a needle from the scan set fails the planted-control arm; adding `node:child_process` to any module fails the zero-hit arm.
- The command module is added to the delivered scan; if it legitimately holds a non-execution capability, that capability is added to the declared allowance with a reason in the plan, never silently excluded.

#### TC-MIG-030 - Credential canaries never reach any verdict surface

**Scenario Type**: Negative (the extended firewall)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-1, NFR-4, C-3 (TDR-0087), RSK-2, A-7
**Test Type(s)**: Contract, Checks
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/provider-migrate-secrets.test.ts` (through `createConfigProgram` + `runCli`, the composed handler — never a direct `parseProviderMigrateSource` call), fixture `tests/fixtures/provider/migrate/credentials.ts`
**Tags**: @backend, @integration, @checks, @security

**Preconditions**:
- `skipped-creds.sh`: a source whose construct is on **line 3** (so the skip is `shell-construct` at line 3), declaring a credential-shaped name `ZAI_API_KEY` with the canary value `CANARY-API-KEY-0001` on an earlier line, plus a synthetic marker on the construct line.
- `admitted-creds.sh`: an admitted source declaring `ADOS_ZAI_PEAK_START_UTC=21600` (maps) and a second credential-shaped name `GITHUB_ACCESS_TOKEN` (suffix `_ACCESS_TOKEN`) with the canary value `CANARY-API-TOKEN-0002`.
- `unmapped.sh`: an admitted source declaring only `ADOS_HOOK_AGENT=pm`, so it maps nothing (the total-refusal arm needs an admitted all-unmapped source beside the skipped one).
- A scanner driven by a planted canary in its own control arm, and a non-credential visibility control.

**Steps**:
1. **Clean arm:** run `admitted-creds.sh` alone (no hook) humanly and with `--json`, through the composed handler.
2. **Partial arm:** run `skipped-creds.sh` + `admitted-creds.sh` (no hook) humanly, with `--json`, and with `--write --json`, through the composed handler. This is the only arm with both a skipped and an admitted source.
3. **Total-refusal arm:** run `skipped-creds.sh` + `unmapped.sh` with `--hook <absent-path>` humanly and with `--json`, through the composed handler; nothing maps, so the verdict is the refusal.
4. For every arm, serialise **every** surface — stdout, stderr, the whole envelope, `data.report` when present, `data.proposal` when present, the `migrate sources:`/`migrate skipped:`/`migrate mapped:`/`migrate unmapped:` lines, the partial summary, the single refusal summary, the proposal header and the written document — and scan each byte string for **both** canaries and for the marker.
5. Assert the skipped source's `reason` is `shell-construct` at `line: 3` (never credential-shaped) and that the admitted credential appears only as `{name, target}` plus a `{name, style: "literal"}` reference in the proposal.
6. Run the scanner's positive control and the non-credential visibility control.

**Expected Outcome**:
- **Clean:** exit `0`, `data` present; neither canary matches any surface; `GITHUB_ACCESS_TOKEN` is in `mapped` as `{name: "GITHUB_ACCESS_TOKEN", target: "provider.credentials.github.sourceKey"}` and its value is nowhere; a non-credential value is still visible (not blanket-redacted).
- **Partial:** exit `1` with `data.proposal` and `data.report`; the skipped entry carries `reason: "shell-construct"`, `line: 3`, no value and no fragment; neither canary matches the report, the proposal, the `migrate skipped:` line, the partial summary, the `# sources skipped:` header or the written document.
- **Total refusal:** exit `1`; `provider.migrate.refused`; `no-mappable-source`; no proposal and no `data` member; the single summary names `skipped-creds.sh` with `shell-construct` at line 3 and `unmapped.sh` with `ADOS_HOOK_AGENT` unmapped; neither canary matches stdout, stderr, the error envelope or that summary; nothing is written.
- The scanner fires on its planted canary in the control arm, and the non-credential control proves the scan is not a blanket redaction.

**Notes / Clarifications**:
- The arms must traverse the **composed handler** (`createConfigProgram` + `runCli`); a direct `parseProviderMigrateSource` call does not observe the skip row, the `migrate skipped:` line, the partial summary, the header or the written document, which is the surface the finding names. The delivered direct-seam call alone does not satisfy AC-F6-1.
- AC-F6-1's When-clause is "every verdict and the `--write` path", so the case carries a clean, a partial and a total-refusal arm; TDR-0087 C-3 is the same requirement. The partial arm is the only one that can carry both a skipped and an admitted source, which is why the clean arm removes the skipped source and the refusal arm adds an admitted all-unmapped one.
- A credential-shaped name in an admitted source always produces a `mapped` reference, so it cannot by itself reach a total refusal; the refusal arm keeps the canary in the skipped source.
- Negative/mutation control: removing a canary from the scan set fails the control; adding the credential value to any surface, or to the refusal summary, fails by byte match. TDR-0087 revisit trigger 6 is this case.
- Both credential-shaped names use delivered suffixes (`ZAI_API_KEY` → `_API_KEY`, `GITHUB_ACCESS_TOKEN` → `_ACCESS_TOKEN`); no name outside the seven (`_API_KEY`, `_API_TOKEN`, `_ACCESS_TOKEN`, `_SECRET`, `_PASSWORD`, `_PRIVATE_KEY`, `_CLIENT_SECRET`) is introduced, so the firewall classifies both before their values are examined.

#### TC-MIG-031 - `--write` on a partial verdict: header, exit 1, create-only

**Scenario Type**: Corner Case (a partial artifact that must carry its partial state)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-1, DM-5, NFR-6, DEC-7, A-3, NG-5
**Test Type(s)**: Behaviour, Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`
**Tags**: @backend, @integration, @provider

**Preconditions**:
- Mixed fixture (at least one admitted, at least one skipped), hook absent, checkout present, target absent.
- A second tree whose sources are all unmappable and whose `.jaiship` directory does not exist.

**Steps**:
1. Run `--write --json`; read the created document and compare it byte-for-byte with `data.proposal`; assert `report.writtenPath`.
2. Parse the header; assert `# sources read:` per admitted file, `# sources skipped:` per skip with reason, line and its declared-bound `summary` where the skip is a cap skip, `# sources absent:` for the hook, `# unmapped names:`. Run the same case once with a cap-skip fixture so the written header carries `: <summary>`.
3. Re-run `--write --json`; snapshot the document before and after.
4. Run the all-unmappable tree with `--write --json`; assert the refusal and the absence of `.jaiship` and of any file.

**Expected Outcome**:
- Created document at the checkout root, bytes equal to the proposal; exit `1`; `writtenPath` set.
- Header carries all four line families; the skip line names the path, reason, line and, for a cap skip, the declared-bound `summary`; no source content appears.
- Re-run: `target-exists`, exit `1`, document byte-identical (digest, mode and mtime unchanged).
- All-unmappable: `no-mappable-source`, exit `1`, nothing written, no directory created.

**Notes / Clarifications**:
- Negative/mutation control: a partial run that refuses to write (delivered behaviour) fails; a merge/update of an existing target fails the byte-identity arm; a directory created on a refusal fails.
- Whether a partial write creates a missing parent directory is unstated (OQ-T1); the positive arm asserts creation only where the delivered create path already resolves, and the refusal arm asserts absence.

#### TC-MIG-032 - The verdict in the human stream and in `--json`

**Scenario Type**: Contract
**Impact Level**: High
**Priority**: High
**Related IDs**: F-8, AC-F8-1, DM-4, NFR-5, DEC-13
**Test Type(s)**: Behaviour, Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`, `tests/checks/provider-migrate-cli.test.ts` (re-pins `TC-MIG-014`)
**Tags**: @backend, @integration, @provider

**Preconditions**:
- Clean, partial and total-refusal fixtures; the total-refusal fixture has two skipped sources with distinct reasons and lines, and a separate **all-unmapped** fixture (an admitted source whose names are all unmapped, plus a skipped source) exercises the by-name summary.
- A partial fixture that also carries a **zero-assignment admitted source** (comments and blank lines only) beside a mapped source and a skip, for the F-11 well-formedness arm.
- A partial fixture with a 262,145-byte over-cap skip beside a mapped source, for the declared-bound `summary` parity.

**Steps**:
1. Run each fixture humanly and with `--json`.
2. Parse stderr into its `migrate …` line families; parse `data.report` when the verdict carries data.
3. Compare the facts named by the human stream with the report's rows and arrays: every `migrate sources:` entry is one present source with its state and bytes; every `mapped`/`unmapped` report entry has its human line; the count of `migrate skipped:` lines equals the number of `state: "skipped"` rows, exactly one per skip.
4. Run the partial fixture once more with `--write --json`; assert `migrate wrote:` names the written path and the `# sources skipped:` header carries the same skip entries as the diagnostic lines.
5. Assert the total-refusal summary's membership: the identity string, the reason, every skipped path, every reason, every line and every declared-bound `summary`, and — in the all-unmapped fixture — each admitted source and each of its unmapped names.

**Expected Outcome**:
- Clean: `migrate sources:` one entry per present source with state and bytes; `migrate mapped:` lists every mapped entry; `migrate unmapped:` lists every unmapped name (absent when empty); no `migrate skipped:`; `migrate wrote:` absent without `--write`.
- Partial: the same line families plus exactly one `migrate skipped:` line per skip, each carrying its reason, its line where present and its declared-bound `summary` where the skip is a cap skip; `migrate wrote:` names the written path with `--write`; `--json` `data.report.sources[]` carries the same rows and `mapped`/`unmapped` arrays; the summary names the mapped count, the admitted count and every skip. The zero-assignment partial renders a well-formed summary — no dangling `; `, no empty path, no `; ;` — and the over-cap partial carries `is 262145 bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144` on the `migrate skipped:` line, the summary, the `# sources skipped:` header and the `--json` row.
- Total refusal: no proposal and no report — human stdout carries no proposal; the diagnostic stream carries the delivered failure diagnostic and nothing else — the brand-prefixed identity line `<binary>: provider.migrate.refused` and exactly one `summary:` line, in human mode and under `--json` alike; `--json` stdout carries only the error envelope and never `data`. The envelope's `error.code` is `provider.migrate.refused`, and the `summary:` line carries `no-mappable-source`, every skipped path, its reason, its line and its declared-bound `summary` where present, and, in the all-unmapped arm, each admitted source and each of its unmapped names (names only, never a value). No `migrate sources:`, `migrate mapped:` **or `migrate unmapped:`** line family appears in either mode.

**Notes / Clarifications**:
- This case owns the human-stream parity assertions the change removed from the golden suite: `migrate mapped:` and `migrate unmapped:` are asserted here (and restored there) rather than left to the proposal bytes.
- The pinned line shape is `migrate skipped: <path>: <reason>[ at line <n>][: <summary>]` (§16.1) and the header `# sources skipped: <path> (<reason>[ at line <n>][: <summary>])` (DM-5). The summary's exact punctuation is an example; the test asserts membership of the identity, reason, paths, reasons, lines, declared-bound summaries and names, not a sentence template (OQ-T3).
- Negative/mutation control: an aggregate `migrate sources:` row, a missing `migrate mapped:`/`migrate unmapped:` line, a skip without a reason, a duplicated or dropped `migrate skipped:` line, a refusal summary missing one path, or, in refusal mode, a `migrate …` line family or a second `summary:` line fails by name.

#### TC-MIG-033 - The guides carry the conversion and proof procedure

**Scenario Type**: Contract
**Impact Level**: High
**Priority**: High
**Related IDs**: F-9, AC-F9-1, NFR-7, DOD-4, DOD-6, §22
**Test Type(s)**: Contract, Checks
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/doc-conformance.test.ts` (new `GH375_ROWS` + `gh375Violations`)
**Tags**: @docs, @checks

**Preconditions**:
- The two pages exist: `doc/guides/zai-peak-hours-hook.md` and `doc/guides/provider-conditions-and-parks.md`.

**Steps**:
1. Declare a `GH375_ROWS` table with a `stale` list and a `required` list per page, mirroring the delivered `GH350_PHASE6_ROWS` pattern.
2. Required on **both** guides, as single-line fragments that exist only in the new procedure (not the pre-change common words): `carry its intent by hand` and `provider simulate --fixture <path>`. The old single-word pins `seats`, `chains` and `budgets` are replaced by these fragments so deleting the procedure fails the check.
3. Required on the hook guide: `carry its intent by hand`, `four classes`, `paid-fallback policy`, `per-ticket ceilings`, `provider simulate --fixture <path>`, `zero state writes`, `zero credential reads`, `zero network calls`, `never truncated`, `PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144` and `PROVIDER_MIGRATE_MAX_SOURCES = 64`, plus the executable hook procedure — read the reason, declare the hook's intent in the provider branch, prove it with `provider simulate`, retire the hook from the iteration path.
4. Required on the parks guide: the per-source verdict sentence naming `no-mappable-source` beside mapped and skipped sources, and `carry its intent by hand`.
5. Stale arms: `refuses the whole run` presented as current for a skipped source, `PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 65536`, and `bounded at 64 sources of 65536 bytes`.
6. Run the pass test and a fail-by-name test that removes one phrase from an in-memory copy of the page text (the tree is never written). The control removes **the whole procedure sentence**, not a common word, so a page that still contains `seats`/`budgets` but not the procedure must fail by name.

**Expected Outcome**:
- Zero violations on the real pages.
- Each removed phrase produces a failure naming the page and the phrase; each stale phrase left in place produces a failure naming the page and the phrase.
- Deleting the conversion procedure while leaving the common words `seats`/`chains`/`budgets` in place still fails the check (the F-15 hazard is closed).

**Notes / Clarifications**:
- Phase-7 prose reconciliation beyond the pinned phrases is DOD-6 gate evidence, not this case.
- The five pre-change common-word pins (`seats`, `chains`, `budgets` twice, and the bare `skipped`/`mapped` tokens) are replaced by the fragments above; a single common word that survives deletion of the procedure is not a pin.
- Negative/mutation control: the fail-by-name arm is the control; a conformance check whose required list is empty fails by construction (the delivered `gh350*Violations` shape already reports "no required phrase declared").
- Which page carries which phrase is an interpretation (OQ-T2); the required set is the AC's, distributed by spec §22.

#### TC-MIG-034 - Determinism across repeats, compositions and `--file` permutations

**Scenario Type**: Contract (determinism)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-1, AC-NFR1-1, F-3, C-8 (TDR-0087)
**Test Type(s)**: Behaviour, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts` (extends `TC-MIG-012`)
**Tags**: @backend, @provider

**Preconditions**:
- Two scratch trees with identical relative bytes built in opposite directory-write order, same injected `priorConfigurationDirectoryName` and clock (`nowMs: () => 0`).
- A mixed fixture and `--file` sets `[b.sh, d.sh]`, `[d.sh, b.sh]`, `[d.sh, b.sh, d.sh]`.

**Steps**:
1. Run tree A three times; run tree B once; normalise each scratch root to `<root>`.
2. Capture stdout, stderr and `JSON.stringify(data.report)` for each run.
3. Run the three `--file` permutations on tree A and compare the same three surfaces.
4. Assert `reads` counts: each selected source appears exactly once per run; `lists` is empty on every `--file` run.
5. Assert no date, time, pid or random value appears in any surface.

**Expected Outcome**:
- All surfaces are byte-identical across the three repeats and across the two trees after root normalisation.
- All surfaces are byte-identical across the three `--file` permutations.
- Every selected source is read exactly once per run; no directory listing occurs with `--file`.
- No wall-clock, pid or random field is present.

**Notes / Clarifications**:
- Negative/mutation control: a second read, an order-dependent sort, or a `Date.now()`-derived field fails. `TC-MIG-012` remains the delivered control and keeps its own assertions.

#### TC-MIG-035 - Delivered clean-run parity and the recorded shape extension

**Scenario Type**: Regression (backward compatibility)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-7, AC-F2-1, AC-NFR7-1, DEC-13, RSK-9, GAP-T2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/golden/provider-migrate-golden.test.ts`, fixtures `tests/fixtures/provider/golden/{migrate-proposal.txt,migrate-report.txt}` (delivered control) and the new per-source golden siblings
**Tags**: @backend, @golden, @provider

**Preconditions**:
- The delivered golden pair is committed and is an **unmoved control**: `migrate-proposal.txt` and `migrate-report.txt` keep their delivered bytes for the whole change and are outside every phase's write scope (P-32).
- A **new** golden pair for the per-source output, produced once against the new implementation and committed beside the delivered pair. The update switch (`MIGRATE_GOLDEN_UPDATE=1`) is scoped to the new files only; it is never run against `migrate-proposal.txt` or `migrate-report.txt`.
- The new `migrate-partial-*` and `migrate-refusal.txt` goldens are produced the same way and are new files too.

**Steps**:
1. Run the clean fixture; capture the proposal and report.
2. Parse the delivered proposal's YAML body and the new proposal's YAML body; deep-equal the `provider` branch only (never the header lines).
3. Compare `mapped` and `unmapped` arrays from the delivered report and the new report entry by entry.
4. Compare the new proposal/report against the **new** golden byte-for-byte after root normalisation; assert the delivered pair's digest is unchanged before and after the run and the regeneration command.
5. Assert the documented extensions are exactly: per-source `# sources read:` lines, per-source `sources[]` rows (with `bytes` on the read row), and the `skipped` state/reason members; assert nothing else differs.

**Expected Outcome**:
- The `provider` branches are deep-equal; `mapped` and `unmapped` are entry-equal; the exit is `0` in both.
- The only differences from the delivered output are the recorded per-source extensions.
- The delivered pair's bytes are unchanged; the new goldens match the new implementation exactly.

**Notes / Clarifications**:
- This is the `GAP-T2` conversion: parity is a tree invariant over committed fixtures, never `git diff origin/main-tools...HEAD`.
- Negative/mutation control: a changed mapped target, a changed `provider` value, or an extra envelope key fails. Regenerating the delivered pair — instead of only the new files — is a scope violation and a control defect, not a review note.

#### TC-MIG-036 - The identity, the nine reasons and the exit carrier are closed

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-2, AC-NFR7-1, DM-3, DM-7, NFR-6, DOD-7, §8.5
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-contract.test.ts` / `tests/structure/provider-policy-adoption-reference.test.ts` / `tests/structure/supervision-error-family.test.ts`
**Tags**: @backend, @structure, @provider

**Preconditions**:
- `ERROR_TABLE`, `PROVIDER_MIGRATE_REFUSAL_REASONS`, the provider command definition and `projectExitCode`.

**Steps**:
1. Assert the `provider.migrate.refused` row deep-equals `{domainKind: "provider", category: "user", retryable: false, consequence: "not_landed", projectionClass: "user-validation"}`, with the delivered summary and remediation hint strings unchanged.
2. Assert `PROVIDER_MIGRATE_REFUSAL_REASONS` set-equals the delivered eight plus `no-mappable-source` (nine), and that the Appendix A scope partition holds: `oversized-source`, `shell-construct`, `dynamic-value` skip-only; `target-exists`, `proposal-invalid`, `no-checkout`, `no-mappable-source` whole-run-only; `no-source`, `unreadable-source` both.
3. Call the provider command's `exitProjection` with a migration result whose report carries a skip and with one that does not; assert `user-validation` and `success`.
4. Scan `packages/cli/src/commands/provider.ts` and the migrate handler region of `packages/cli/src/edge.ts` for numeric exit literals; assert none, and that `packages/cli/src/projection.ts` remains the only module mapping the classes to `0/1/2`.
5. Assert `projectExitCode("user-validation") === 1` and `projectExitCode("success") === 0` (the delivered carrier).

**Expected Outcome**:
- The row is exactly as delivered; the reason set is exactly nine with the declared scopes; the projection returns the two classes and no new literal exists.

**Notes / Clarifications**:
- Negative/mutation control: a tenth reason fails by name; a changed category or consequence fails the row equality; a `return 1` in the handler fails the literal census.

#### TC-MIG-037 - Grammar, help and reference pages move together

**Scenario Type**: Contract
**Impact Level**: High
**Priority**: High
**Related IDs**: F-3, F-8, AC-F3-1, AC-F3-2, DM-6, DEC-4, §16.1
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-policy-adoption-reference.test.ts` (re-pins `TC-POL-MIG-002`), `tests/checks/doc-conformance.test.ts` (the ordinal pin), `packages/cli/src/help.ts`, `doc/planning/oss-tooling/milestones/m1/commands/provider.md`, `doc/planning/oss-tooling/cli-command-registry.md`
**Tags**: @backend, @structure, @docs

**Preconditions**:
- The composed provider program; `packages/cli/src/help.ts`; `doc/planning/oss-tooling/milestones/m1/commands/provider.md`; `doc/planning/oss-tooling/cli-command-registry.md`; the `GH375_ROWS`/`GH350_PHASE6_ROWS` doc-conformance tables.
- The nine closed reasons: `no-source`, `unreadable-source`, `oversized-source`, `shell-construct`, `dynamic-value`, `target-exists`, `proposal-invalid`, `no-checkout`, `no-mappable-source`.

**Steps**:
1. Run `--chain x` (a foreign flag) and assert `input.value.rejected` with the message `migrate legacy accepts only --profiles-dir, --hook, --file and --write`.
2. Run `--file` with no value and assert `fallback.invocation` with a message naming `missing value for "--file"`; the parser refuses before the command runs, so this case asserts the identity and message only, and the value-shape read journal belongs to `TC-MIG-024`. Then run `--file a.sh --file b.sh` and assert both are accepted.
3. Read `help.ts`; assert the family page and the provider page each contain the usage line `<binary> provider migrate legacy [--profiles-dir <dir>] [--hook <path>] [--file <name>]... [--write]` and the option row `--file <name>` — `Select one legacy profile file by bare basename; repeatable (migrate legacy)`.
4. Read the M1 page; assert its usage line, its `--file <name>` option row, its exit-status paragraph (0 clean / 1 partial or refusal / 2 platform), the nine-reason list (every token above), and the ordinal phrase `The provider family is the thirtieth prompt-required command family`.
5. Read the registry; assert the `migrate legacy [--profiles-dir] [--hook] [--file <name>]... [--write]` member and the nine-reason list.
6. Stale arms: assert no page presents the three-flag usage or a refusal-only exit status, and that the GH-350-era `twenty-eighth prompt-required command family` pin no longer appears on the M1 page.
7. **Sibling-flag arm (F-16):** run `provider resolve --file x.sh`, `provider quota --file x.sh`, `provider parks list --file x.sh`, `provider profile resolve --file x.sh`, `provider simulate --file x.sh` and `provider watch status --file x.sh`; each must refuse with `input.value.rejected` and its own per-subcommand message (`resolve accepts only --chain and --profile`, `quota accepts only --provider`, `parks list accepts only --all and --provider`, `profile resolve accepts only --agent and --for-spawn`, `simulate accepts only --fixture; chain and profile selection live inside the fixture`, `watch status accepts only --provider`), consuming no value and performing zero filesystem reads.

**Expected Outcome**:
- Every string is present and no stale string survives.
- The two help entries agree with each other and with the reference page; the M1 page and the registry each name `--file` and all nine reasons.
- The ordinal phrase is pinned on the M1 page (`The provider family is the thirtieth prompt-required command family`), replacing the stale `twenty-eighth` pin.
- All six sibling subcommands refuse `--file` with `input.value.rejected` and their own message; none accepts or consumes the value.
- A missing `--file` value is the parser's `fallback.invocation`, not a migration verdict; the parser refuses before the command runs, so the zero-filesystem-operation journal is asserted by `TC-MIG-024` for value-shape refusals, not here.

**Notes / Clarifications**:
- No automated exact-string pin of the usage line existed before this change; `TC-MIG-037` adds it so help and reference cannot drift.
- `F-14` re-pins the ordinal: the doc-conformance required phrase becomes `The provider family is the thirtieth prompt-required command family` (the page's own leading clause), and the GH-350-era *twenty-eighth* pin is reduced to ordinals (install 28th) rather than guarding an unrelated clause.
- `F-16` is grammar hygiene, not containment: the value is never read, so the assertion is the refusal identity and message on each sibling, not a read journal.
- Negative/mutation control: updating only `help.ts` fails the page assertion; updating only the page fails the help assertion; the old message fails the composed run; omitting one of the nine reasons from a page fails by name; accepting `--file` on a sibling fails that sibling's arm.

#### TC-MIG-038 - Declared bounds, reasons and exports are pinned by name

**Scenario Type**: Contract (inventory)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-2, AC-NFR7-1, DM-1, DM-3, NFR-7, DOD-7
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-contract.test.ts`, `tests/structure/content-inventory.test.ts`
**Tags**: @backend, @structure, @provider

**Preconditions**:
- `PROVIDER_MIGRATE_SOURCE_MAX_BYTES`, `PROVIDER_MIGRATE_SOURCE_MAX_LINES`, `PROVIDER_MIGRATE_MAX_SOURCES`; `tests/fixtures/provider/contract-inventory.json`; the reader and parser modules.

**Steps**:
1. Assert the three constants are `262144`, `2000`, `64`; assert `INVENTORY.bounds.migrateSourceMaxBytes === 262144` and the other two bounds are unmoved.
2. Assert the worst case: `PROVIDER_MIGRATE_MAX_SOURCES * PROVIDER_MIGRATE_SOURCE_MAX_BYTES === 16 * 1024 * 1024` and the value is ≤ the declared 16 MiB ceiling.
3. Assert the exact exported-member sets of `core/src/provider/migrate.ts`, `adapters/src/file/provider-migrate-source.ts` and `core/src/contracts/provider.ts` equal the delivered set plus the members this contract declares (set equality in both directions, failing by name on an extra or a missing member).
4. Assert the report/source-state contract members exist: the `skipped` state, `reason` and `line` on the skip row; no new envelope key.
5. Assert the ports inventory (`tests/fixtures/ports/v1-contract-inventory.json`) still lists the constant name only, with no value.

**Expected Outcome**:
- All values, counts and export sets are exact.
- A value left at 65,536, an unlisted export, or an extra key fails by name.

**Notes / Clarifications**:
- The inventory is a maintained invariant (§22): adding an export without listing it fails, and listing one the tree does not export fails.
- Negative/mutation control: renaming a helper changes the export set and fails; the arithmetic assertion is the `NFR-3` worst-case bound.

#### TC-MIG-039 - Skip-reason precedence is fixed

**Scenario Type**: Corner Case (the closed matrix)
**Impact Level**: High
**Priority**: High
**Related IDs**: F-1, F-4, AC-F1-1, AC-F4-2, DM-3, OQ-6, DEC-8, Appendix A
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts` (re-pins `TC-MIG-003`)
**Tags**: @backend, @provider

**Preconditions**:
- A directory containing one admitted static source (so skips are visible in `data.report`) plus one probe fixture per arm:
  - A1: declared size 262,145, `readText` throws, contains a dynamic value.
  - A2: declared size 10, actual content 262,145 bytes, dynamic value.
  - A3: over both the byte and line caps.
  - A4: a dynamic value at line 3 and a `shell-construct` at line 12.
  - A5: a `shell-construct` at line 3 and a dynamic value at line 12.
  - A6: a named `--file` that is absent (also dynamic-shaped were it present).

**Steps**:
1. Run each arm with `--json`; read the probe's row.
2. Assert `{reason, line}` exactly, and for A1 assert `reads` does not contain the probe path.
3. Run each arm twice and compare the row byte-for-byte.

**Expected Outcome**:
- A1: `oversized-source`, no `line`, **zero reads** of the probe (the declared size is checked first).
- A2: `oversized-source` (byte length), no `line`.
- A3: `oversized-source` naming `PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144` (byte length before line count), not the line bound.
- A4: `dynamic-value` at `3`. A5: `shell-construct` at `3`.
- A6: `no-source`, no `line`.
- Paired runs produce identical rows.

**Notes / Clarifications**:
- The order is declared once (size → readability → byte length → line count → grammar; the grammar's first failing line decides the reason and line) and this case is its only oracle.
- Negative/mutation control: reporting the line cap for A3, or line 12 for A4, fails.

#### TC-MIG-040 - Selection failure and the empty set stay whole-run

**Scenario Type**: Negative (delivered reasons keep their meaning)
**Impact Level**: High
**Priority**: High
**Related IDs**: F-2, AC-NFR7-1, DM-3, OQ-2, RSK-12, Appendix A
**Test Type(s)**: Behaviour, Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts` (re-pins `TC-MIG-001` and the `TC-MIG-011` directory arm)
**Tags**: @backend, @integration, @provider

**Preconditions**:
- (a) A profiles directory that exists but `readDirectory` throws, no `--file`, hook absent.
- (b) No directory, no hook, no `--file` (an empty selected set).
- (c) A directory with no `.sh` files, hook absent.

**Steps**:
1. Run each with `--json` and with `--write --json`.
2. Assert the error code, reason, summary membership, stdout, exit and tree state.

**Expected Outcome**:
- (a) exit `1`, `provider.migrate.refused`, summary names `unreadable-source` and the directory; no proposal is emitted (human stdout carries none, `--json` carries only the error envelope); nothing written.
- (b) exit `1`, `no-source`; the selected set is empty; no target.
- (c) exit `1`, `no-source`.
- All three: no proposal, no target directory, tree snapshot equal; every read inside the scratch root.
- No arm fires `no-mappable-source` (an empty or unlistable selection is not a non-empty selected set with no mappable name).

**Notes / Clarifications**:
- Negative/mutation control: treating an unlistable directory as a set of absent files (a silent skip) fails; firing `no-mappable-source` for an empty set fails. These are the delivered meanings `AC-NFR7-1` protects.

#### TC-MIG-041 - Reference-host evidence: nine skipped, none admitted

**Scenario Type**: Regression (delivery evidence, not an acceptance criterion)
**Impact Level**: High
**Priority**: Medium
**Related IDs**: AC-F2-3, NFR-5, DOD-8, NG-7, A-2, RSK-7, §10
**Test Type(s)**: Behaviour, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`, fixture `tests/fixtures/provider/migrate/reference-host.ts`
**Tags**: @backend, @provider, @evidence

**Preconditions**:
- A data module that materialises **synthetic** replicas: eight profile files whose first offending lines are 11, 13, 13, 22, 27, 31, 40 and 45 (each dynamic-valued, each with a comment/blank prefix so the line is exact), and a hook of the measured shape (75,217 bytes, 1,672 lines, first construct at 133) reusing `hook-shape.ts`.
- All content is synthetic; the fixture root is a `tmp/tmpdir` scratch root; no `$HOME`, no `~/.ados`, no operator path appears anywhere.

**Steps**:
1. Materialise and assert the fixture's shape: 8 profile files, the declared first-offending lines, and the hook's 75,217 bytes / 1,672 lines / line 133.
2. Run `--profiles-dir <scratch>/profiles --hook <scratch>/hook --json`; capture the summary, the tree and the journal.
3. Assert every recorded path is inside the scratch root (the synthesised-shape proof).

**Expected Outcome**:
- Exit `1`; `provider.migrate.refused`; `no-mappable-source`; the summary names **nine** skipped sources — eight `dynamic-value` at the declared lines and one `shell-construct` at 133 — and zero admitted.
- No proposal is emitted (human stdout carries none; `--json` stdout carries only the error envelope); nothing is written; no target directory exists.
- The containment assertion holds, proving the case is a reproduction and not a read of an operator home.

**Notes / Clarifications**:
- This is DOD-8's evidence. It is explicitly **not** a runtime assertion over the reference host and **not** an acceptance criterion (NG-7, spec §10). A host that produces a proposal is neither required nor excluded.
- Negative/mutation control: a fixture that maps one profile fails the "none admitted" assertion; a real-home path in the fixture fails the containment assertion.

#### TC-MIG-042 - A non-mappable flag literal and a prototype-key derivation are disclosures, never a refusal

**Scenario Type**: Corner Case (the mapping-stage boundary)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-5, AC-F1-3, AC-F5-1, DM-3, DM-4, DM-8, NFR-2, NFR-5, DEC-11, OQ-5, RSK-5
**Test Type(s)**: Behaviour, Integration, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts` (re-pins the `TC-MIG-006` `yes` arm), fixture `tests/fixtures/provider/migrate/mapping-disclosure.ts`
**Tags**: @backend, @integration, @provider

**Preconditions**:
- Arm 1: one source inside the grammar declaring `ADOS_ZAI_PEAK_START_UTC=21600` (maps) and `ADOS_ZAI_QUOTA_DISABLED=yes` (the mapping table's only flag, with a literal that is not one of its accepted literals `0`/`1`); hook absent.
- Arm 2: the same source with only `ADOS_ZAI_QUOTA_DISABLED=yes` (nothing else maps).
- Arm 3: two sources, one declaring `ADOS_ZAI_QUOTA_DISABLED=1` and one declaring `0`, each beside a mapping name; plus a source that does not declare the flag, as the absent control.
- Arm 4 (**direct prototype-name arm**, **seven names**): one source declaring `toString=x`, `hasOwnProperty=x`, `__proto__=x`, `valueOf=x`, `isPrototypeOf=x`, `constructor=x` and `prototype=x`, each beside `ADOS_ZAI_PEAK_START_UTC=21600` (which maps); the all-unmapped variant declares `toString=x` alone. Run with `--json` (the delivered shape).
- Arm 5 (**derived-profile prototype arm**, F-19): a source declaring `ADOS_ZAI_PEAK_START_UTC=21600` (mapped companion) beside `OC_ADOS_MODEL_PROFILE=__proto__` and `OC_ADOS_AGENT_X_MODEL=foo`. The profile literal is a string **value**; it would become a path segment only in the derived agent-model target. A companion-less variant carries the same two names without `ADOS_ZAI_PEAK_START_UTC`.
- Arm 6 (**derived-agent-token prototype arm**, F-19/F-31): a source declaring `OC_ADOS_MODEL_PROFILE=zai` beside `OC_ADOS_AGENT___proto___MODEL=bar` (the agent token is `__proto__`), so the derivation reaches the agent-token guard; the companion variant adds `ADOS_ZAI_PEAK_START_UTC=21600`, and the companion-less variant drops only that peak line.
- Arm 7 (**prototype-key cells arm**, F-32): a table-driven set of four cells, one variable per derived position — `OC_ADOS_MODEL_PROFILE=constructor` beside `OC_ADOS_AGENT_X_MODEL=foo`; `OC_ADOS_MODEL_PROFILE=prototype` beside the same agent name; `OC_ADOS_MODEL_PROFILE=zai` beside `OC_ADOS_AGENT_CONSTRUCTOR_MODEL=bar`; and `OC_ADOS_MODEL_PROFILE=zai` beside `OC_ADOS_AGENT_PROTOTYPE_MODEL=bar` — plus an ordinary-derivation control (`OC_ADOS_MODEL_PROFILE=zai` beside `OC_ADOS_AGENT_X_MODEL=foo`).
- Arm 8 (**hostile-table setPath arm**, F-33): a direct `buildProviderMigrationProposal` call with a synthetic table whose paths hold `__proto__`, `toString`, `constructor`, `prototype` and `hasOwnProperty`; own values are read through property descriptors, never member access. This is a seam test by design: the shipped table cannot construct a hostile path, so no composed arm can distinguish the own-property `setPath` from the pre-fix body.
- A unique marker on the `yes` line, and the literal `yes` itself, are scanned for.

**Steps**:
1. Run arm 1 with `--json` and humanly; parse `data.report`, the proposal and the exit.
2. Run arm 2 with `--json`; capture the refusal summary.
3. Run arm 3; assert the flag maps for `1` and `0`, and that the source which does not declare it contributes no `mapped` entry and no `enabled:` leaf.
4. For arms 5, 6 and 7: snapshot `Object.getOwnPropertyNames(Object.prototype).sort()` **before** the run; run each arm with `--json` (mapped-companion and companion-less variants for 5 and 6; all four cells plus the control for 7); snapshot again **after**; assert the snapshots are equal and that `({}).seats === undefined` and `({}).model === undefined`. Arm 4 takes no snapshot.
5. Arm 8: snapshot `Object.prototype`; call `buildProviderMigrationProposal` with the hostile table; assert every constructed node is an own property (descriptor check), no inherited read occurred, no `Object.prototype` own property was added or changed, and every `mapped[]` target exists in the emitted branch; snapshot again.
6. Scan every surface (stdout, stderr, the envelope, the report, the diagnostic lines, the header and a `--write` document) for the marker and for the literal `yes`.

**Expected Outcome**:
- Arm 1: exit `0`; the source is `state: "read"` with no `skipped` row and no `migrate skipped:` line; `report.unmapped` contains `ADOS_ZAI_QUOTA_DISABLED`; `report.mapped` contains the peak name; the proposal carries `startSecondsOfDay: 21600` and **no** `enabled:` leaf for that entry; no error identity and no mapping-stage refusal.
- Arm 2: exit `1`; `no-mappable-source`; the summary names the admitted source and `ADOS_ZAI_QUOTA_DISABLED` by name (names only, never its value), per the all-unmapped arm; no proposal and no `data`.
- Arm 3: `ADOS_ZAI_QUOTA_DISABLED=1` yields `enabled: false` and `=0` yields `enabled: true`, exactly as delivered; the source that does not declare the flag contributes no `enabled:` and no `mapped` entry for the name.
- Arm 4: the mapped companion keeps the run typed — exit `0`, `data` present, `report.unmapped` contains all **seven** names, and none of them has a `mapped` entry or a proposal leaf; there is **no** `fallback.internal`, no exit `2`, no thrown exception. The `toString=x`-only variant is the total refusal `no-mappable-source` at exit 1, never `fallback.internal`.
- Arm 5: exit `0` in **both** variants. The profile literal `__proto__` is a string **value**, so `OC_ADOS_MODEL_PROFILE` maps as a value (the proposal carries `base: "__proto__"`); the derived agent-model name (`OC_ADOS_AGENT_X_MODEL`), whose target would interpolate that literal as a path segment, is disclosed `unmapped` and emits no target. There is no `Object.prototype` mutation, no `fallback.internal`, no exit `2`, and the mapped array names no target the YAML does not contain.
- Arm 6: exit `0` in **both** variants. The declared profile maps (`OC_ADOS_MODEL_PROFILE=zai` gives `base: zai`); the derived agent-model name (`OC_ADOS_AGENT___proto___MODEL`), whose target would contain the `__proto__` agent segment, is disclosed `unmapped` and emits no target, and no `__proto__` key or target appears in the report or the proposal. There is no `fallback.internal`, no exit `2`, the `Object.prototype` snapshot is unchanged, and removing the agent-token guard fails this arm.
- Arm 7: each of the four cells exits `0` with no error; the profile maps (`base: constructor`, `base: prototype` or `base: zai`); the derived agent-model name is disclosed `unmapped` and no agent name is mapped; no mapping target holds the cell's key as a segment and no such key appears in the proposal; no `fallback.internal`; the ordinary-derivation control exits `0`. One prototype snapshot around the loop shows no mutation. Each cell fails alone under a mutant that drops its own key or its own position's check, so the two checks are pinned independently.
- Arm 8: the builder writes own nodes only; no inherited property is read or written, no `Object.prototype` own property is added or changed, the call does not throw, and every `mapped[]` target is present in the emitted branch. A reverted `setPath`, a write by assignment, an inherited read, or a leaf written by assignment each fails this arm.
- Arms 5, 6 and 7: `Object.prototype`'s own-property names are identical before and after, and no `seats` or `model` own property is observable on a fresh object.
- The literal `yes` and the marker appear in no surface; the name appears only where the contract names it (`unmapped` or the refusal summary).

**Notes / Clarifications**:
- This is the acceptance case for DEC-11: the delivered whole-run `dynamic-value` refusal for this input is removed, and the source is not skipped. `TC-MIG-006` keeps the accepted-literal table (`1`/`0`/absent) and is re-pinned only on its `yes` arm.
- Arm 4 pins the typed-verdict invariant F-5 names: the **seven** grammar-admitted names (including `prototype`) must be disclosed `unmapped`; an inherited-property throw is `fallback.internal` at exit 2, outside every row of spec §8.6. The arm is one source with all seven names under `--json`; its variant is `toString=x` alone. It takes no prototype snapshot.
- Arms 5, 6 and 7 pin F-19's derived-segment validity (DM-8): a prototype-key profile literal or agent token is declined and disclosed `unmapped` at a typed verdict, and must not write onto `Object.prototype`. Arm 6's precondition is now satisfied — `OC_ADOS_MODEL_PROFILE=zai` makes the derivation reach the agent-token guard rather than returning early — which closes the iteration-3 gap; the earlier arm never reached the guard.
- Arm 7 closes the constructor/prototype question: both keys are declined in **both** derived positions, one cell per key and position, each observing its own key and its own position's check; a single prototype snapshot covers the loop.
- Arm 8 pins the own-property `setPath` semantics (F-33): it is a seam test on the source module by design, because the shipped table cannot build a hostile path; the builder is driven directly with a hostile table and the assertion is own-property construction plus no `Object.prototype` mutation, not a composed verdict.
- Negative/mutation control: a mapping-stage refusal, a skip row for the source, the literal's presence in any output, a missing `enabled:` mapping for `1`/`0`, a `fallback.internal`/exit-2 outcome, a mapped target absent from the YAML, or an added `Object.prototype` own property in any arm fails. Removing one of the seven direct-name lookups fails arm 4; removing the profile or agent guard fails arm 5 or arm 6; dropping a cell's key or position check fails arm 7; a reverted or assigning `setPath` fails arm 8.

#### TC-MIG-043 - A name declared twice is carried once, from the first source

**Scenario Type**: Corner Case (deterministic deduplication)
**Impact Level**: High
**Priority**: High
**Related IDs**: F-1, AC-NFR1-1, NFR-1, NFR-5, RSK-10, DM-4
**Test Type(s)**: Behaviour, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-migrate.test.ts`, fixture `tests/fixtures/provider/migrate/duplicate-name.ts`
**Tags**: @backend, @provider

**Preconditions**:
- Two admitted static sources `a.sh` and `b.sh` (profiles sort before the hook) that both declare `ADOS_ZAI_BUFFER_SECONDS`, `a.sh` with `1800` and `b.sh` with `7200`; `b.sh` also declares a distinct name `ADOS_ZAI_MAX_SLEEP_LOOPS=12`; hook absent.
- A second composition where the same duplicate name is additionally declared in a static hook; a third where the directory is materialised in the opposite order.

**Steps**:
1. Run `--json`; parse `report.mapped`, `report.sources` and the proposal.
2. Repeat with the hook declaration present; repeat with the directory built in the opposite order.
3. Count the entries and values for the duplicate name.

**Expected Outcome**:
- Exit `0`; `mapped` contains exactly **one** entry for `ADOS_ZAI_BUFFER_SECONDS`, `{name: "ADOS_ZAI_BUFFER_SECONDS", target: "<delivered target>"}` (the first source in selection order), and the proposal branch carries that first source's literal `bufferSeconds: 1800`; no duplicate entry and no error.
- `b.sh` is present as a `state: "read"` row and its distinct name `ADOS_ZAI_MAX_SLEEP_LOOPS` is in `mapped`, with `maxSleepLoops: 12` in the proposal, proving the later source was admitted and its other names were not lost.
- With the hook declaring the same name, the profile source still wins (profiles before the hook) and the hook's declaration is neither repeated nor an error.
- All three runs produce byte-identical output after root normalisation.

**Notes / Clarifications**:
- This is the case RSK-10 requires; the earlier `TC-MIG-016`/`TC-MIG-017` fixtures use disjoint names and cannot prove the rule. The rule is a name, not a source: no source is omitted.
- Negative/mutation control: a later-declaration overwrite (`7200`), a repeated `mapped` entry, a duplicate error, or a dropped second-source name each fails. Duplicate declarations *within one source* are not pinned here (see OQ-T8).

## 6. Environments and Test Data

### 6.1 Environment

- Local development only. `bun test` for the narrow suites; `TMPDIR=$PWD/tmp/tmpdir pnpm check` for the aggregate gate. No network, no vendor endpoint, no credential port use, no wall clock, no real home.
- The composed CLI is driven in process through `createConfigProgram` + `runCli` with an injected store (`makeTempRoot` / `openStore` / `removeRoot`), an injected clock (`nowMs: () => 0`), an injected environment whose `HOME` is the scratch home, and an injected `priorConfigurationDirectoryName` (`.delivery-os`).
- Every scratch root is created with `mkdtempSync(join(process.cwd(), "tmp/tmpdir", "<label>-"))` and removed in `finally`. The repository's own `scripts/hooks/**` files are never mutated and never copied into a write target.

### 6.2 Injected fact source (the read journal)

The behaviour suite uses its **own inline recorder** over the real node facts (`tests/behaviour/provider-migrate.test.ts:73-100`), extended with the `size` member the size-first arms need. It records `reads`, `exists`, `lists` and `sizes` per path, so "read once", "never opened", "never listed", "size checked before read" and "contained" are positive observations rather than absences.

The shared `recordedMigrateFacts`/`expectInside` helper module (`tests/fixtures/provider/migrate/facts.ts`) was **removed in phase 6** (F-9): it was imported by no suite. No case references it, and no case may require it to exist. The properties it would have provided are kept by the inline recorder:

- `size` is consulted only when the reader is about to read; a size-only refusal records an entry in `sizes` and **no** entry in `reads`.
- A path the fixture does not materialise is absent: `exists` returns false and `readText` throws.
- An unreadable path is made to throw without recording a read/list, so "unreadable" is distinguishable from "read".
- Containment is asserted from the journal's own paths: every recorded path is a descendant of the scratch root, and a test that reads a real home fails that assertion. Each case's harness owns the assertion; there is no shared `expectInside`.

**Real-scratch exception (symlink arms).** The in-memory entries cannot express a symlink, so `TC-MIG-024` arms 5–7 use the **real** scratch tree: a real `symlinkSync` created inside the materialised profiles directory under `tmp/tmpdir`, read through the same counting wrapper over the node facts (`exists`/`size`/`readText`/`readDirectory`). The wrapper records the same journal, so `reads`/`lists`/`exists`/`sizes` assertions are unchanged, and the journal-path containment check still proves the constructed path is inside the scratch root. The harness change is confined to these arms: no fixture module and no stub of the reader.

### 6.3 Fixtures to add

| Fixture | Purpose | Notes |
|---|---|---|
| `tests/fixtures/provider/migrate/cases.ts` | Named static/dynamic/minimal source texts with declared first-offending lines | Shared by the mixed, selection and precedence cases |
| `tests/fixtures/provider/migrate/mixed-directory.ts` | The one-dynamic/three-static set and its first/middle/last rename variants; the removed-skip control | Names disjoint by construction |
| `tests/fixtures/provider/migrate/selection.ts` | Four static profiles `a.sh`..`d.sh` and the two-file control | |
| `tests/fixtures/provider/migrate/bounds.ts` | Pad-to-exact-byte and exact-line generators; the two count fixtures — **A**, 64 sources that map (`p000.sh` declares `ADOS_ZAI_PEAK_START_UTC=21600`, `p001.sh`..`p063.sh` declare `ADOS_ZAI_MAX_SLEEP_LOOPS=12`), for the clean arm; **B**, 65 sources that declare only `ADOS_HOOK_AGENT=pm`, for the refusal arm — their static-hook companions C/D, and the marker strings | Asserts byte/line counts at build time; the count arms use different fixtures because exit 0 requires a mapped name |
| `tests/fixtures/provider/migrate/hook-shape.ts` | Deterministic 75,217-byte / 1,672-line / line-133 program shape and its declarative twin | `TC-MIG-026`, `TC-MIG-041` assert the counts before use |
| `tests/fixtures/provider/migrate/canary-execution.ts` | The substitution/backtick/`source`/`eval`/conditional/redirect source and the recording target path | Synthetic paths only |
| `tests/fixtures/provider/migrate/credentials.ts` | Credential-shaped names with `CANARY-…` values: one in a skipped source, one in an admitted source, and an admitted all-unmapped source for the total-refusal arm; plus the scanner's planted control | No real-shaped secret |
| `tests/fixtures/provider/migrate/reference-host.ts` | The 8-profile + hook-shape replica with the measured first-offending lines | Synthetic; evidence only |
| `tests/fixtures/provider/migrate/mapping-disclosure.ts` | The `ADOS_ZAI_QUOTA_DISABLED=yes` source beside a mapping name, the flag-only source, the `0`/`1` sources, the seven direct prototype-name sources, the two derived-segment sources, the four F-32 prototype-key cells and the hostile table for the F-33 builder arm; plus the marker/literal scan set | `TC-MIG-042`; the flag is the mapping table's only flag |
| `tests/fixtures/provider/migrate/duplicate-name.ts` | The two admitted sources declaring one name (`1800` vs `7200`), the hook variant and the reversed-order builder | `TC-MIG-043`; `b.sh` keeps a distinct name |
| `tests/fixtures/provider/golden/migrate-partial-{proposal.txt,report.txt}` | New goldens for the partial verdict | New files, produced once and committed; never the delivered pair. Re-pinned by the F-4 remediation: the header and the skip rows gain `: <summary>` for cap skips (`TC-MIG-027` E1/E3) |
| `tests/fixtures/provider/golden/migrate-refusal.txt` | New golden for the total-refusal summary (normalised paths) | New file, produced once and committed; re-pinned only if its fixture carries a cap skip (the F-4 `summary`) |
| `tests/fixtures/provider/golden/migrate-clean-per-source-{proposal.txt,report.txt}` | The new per-source clean golden (`TC-MIG-035`) | New files; unchanged by F-4 (a clean verdict has no skips); the delivered `migrate-{proposal,report}.txt` pair stays byte-unchanged as the control and is never a regeneration target |

No fixture is named `*.test.ts`. No fixture contains a real credential, a real home path, a wall-clock value or a random value. The `TC-MIG-024` symlink arms materialise a real symlink in the scratch tree and add no fixture module.

### 6.4 Test data rules

- Canary values are synthetic and distinctive (`CANARY-API-KEY-0001`, `CANARY-…`); the credential scanner's positive control is built in memory at run time so no scanned file carries a real-shaped value.
- Credential canaries are asserted absent by byte scan of every surface, never by "the value is not a key".
- Skip-row canaries: a unique marker on a skipped source's construct line and on its padding is asserted absent from every surface, proving a skip carries no content.
- The hook-shape and reference-host fixtures are generated deterministically and assert their exact byte and line counts before the run, so a drift cannot make a size claim vacuous.
- Scratch roots only: every path in a fixture is relative to a `tmp/tmpdir` root; `$HOME` and `~/.ados` never appear in an assertion, and the journal-path containment assertion proves it.
- The symlink arms create their real symlink under `tmp/tmpdir` and remove it with the scratch root in `finally`; the target file is synthetic and contains no real secret or home path.

## 7. Automation Plan and Implementation Mapping

| TC ID | Test file (create or update) | Command | Mocking / injection | Status |
|---|---|---|---|---|
| TC-MIG-016 | `tests/behaviour/provider-migrate.test.ts` | `bun test tests/behaviour/provider-migrate.test.ts` | Composed CLI, injected facts/clock/store | To Implement |
| TC-MIG-017 | same | same | same | To Implement |
| TC-MIG-018 | same | same | same | To Implement |
| TC-MIG-019 | same | same | same | To Implement |
| TC-MIG-020 | same | same | same | To Implement |
| TC-MIG-021 | same | same | same | To Implement |
| TC-MIG-022 | same | same | same | To Implement |
| TC-MIG-023 | same | same | same | To Implement |
| TC-MIG-024 | same | same | Real scratch tree (real symlink) + delivered counting wrapper + zero-operation journal | To Implement |
| TC-MIG-025 | same | same | same | To Implement |
| TC-MIG-026 | same | same | same | To Implement |
| TC-MIG-027 | same | same | Composed CLI + count fixtures A/B/C/D + declared sizes | To Implement |
| TC-MIG-028 | same | same | same | To Implement |
| TC-MIG-029 | `tests/structure/provider-composition-absence.test.ts` | `bun test tests/structure/provider-composition-absence.test.ts` | Source-text scan + planted control | Existing – Update (`TC-MIG-004`) |
| TC-MIG-030 | `tests/checks/provider-migrate-secrets.test.ts` | `bun test tests/checks/provider-migrate-secrets.test.ts` | Composed CLI + in-memory scanner control | Existing – Update (`TC-MIG-005`) |
| TC-MIG-031 | `tests/behaviour/provider-migrate.test.ts` | `bun test tests/behaviour/provider-migrate.test.ts` | Composed CLI + checkout fixture | To Implement |
| TC-MIG-032 | `tests/behaviour/provider-migrate.test.ts`, `tests/checks/provider-migrate-cli.test.ts` | both suites | Composed CLI | Existing – Update (`TC-MIG-014`) + implement |
| TC-MIG-033 | `tests/checks/doc-conformance.test.ts` | `bun test tests/checks/doc-conformance.test.ts` | Page text + in-memory mutation | To Implement |
| TC-MIG-034 | `tests/behaviour/provider-migrate.test.ts` | same | Composed CLI, two trees | Existing – Update (`TC-MIG-012`) |
| TC-MIG-035 | `tests/golden/provider-migrate-golden.test.ts` | `bun test tests/golden/provider-migrate-golden.test.ts` | Committed goldens | Existing – Update |
| TC-MIG-036 | `tests/structure/provider-contract.test.ts`, `tests/structure/provider-policy-adoption-reference.test.ts`, `tests/structure/supervision-error-family.test.ts` | those suites | Direct imports | Existing – Update |
| TC-MIG-037 | `tests/structure/provider-policy-adoption-reference.test.ts` + help parity assertion | `bun test tests/structure/provider-policy-adoption-reference.test.ts` | Composed CLI + file read | Existing – Update (`TC-POL-MIG-002`) |
| TC-MIG-038 | `tests/structure/provider-contract.test.ts`, `tests/structure/content-inventory.test.ts` | both suites | Direct imports + inventory JSON | Existing – Update |
| TC-MIG-039 | `tests/behaviour/provider-migrate.test.ts` | same | Composed CLI + declared sizes | Existing – Update (`TC-MIG-003`) |
| TC-MIG-040 | `tests/behaviour/provider-migrate.test.ts` | same | Composed CLI + failing list/read | Existing – Update (`TC-MIG-001`, `TC-MIG-011`) |
| TC-MIG-041 | `tests/behaviour/provider-migrate.test.ts` | same | Composed CLI + synthetic replica | To Implement |
| TC-MIG-042 | `tests/behaviour/provider-migrate.test.ts` | same | Composed arms 1–7 (including the four F-32 cells) + the F-33 builder seam with a hostile table | Existing – Update (`TC-MIG-006` `yes` arm) |
| TC-MIG-043 | `tests/behaviour/provider-migrate.test.ts` | same | Composed CLI + two-source fixtures | To Implement |

Execution order follows `chg-GH-375-plan.yaml`, whose phases and declared intermediate-red sets govern (`GAP-T1`). Phases 1 and 2 move the byte constant, the reason set, the parser/reader outcomes, the grammar and the handler, so the delivered arms those phases name are red by construction until phase 3 lands them; phase 3 re-pins every moved surface and closes that window, and within phase 3 the order is the new behaviour cases in index order, then the §3.5 re-pins (P-2..P-19 and P-34), then the new goldens (P-15, P-32) last so their diff is reviewed against a stable implementation; the page-pinned rows (P-21..P-28) follow in plan phases 4 and 5. The delivered `migrate-{proposal,report}.txt` pair is never rewritten. The aggregate gate is authoritative at the change boundary: a red arm inside a declared red window is expected, and any red arm outside it is a defect.

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

| ID | Risk | Mitigation in this plan |
|---|---|---|
| TR-1 | A skip is silently dropped and the run reads as clean | `TC-MIG-018` (one row per source, disjoint union, agreeing counts), `TC-MIG-016` (first/middle/last), `TC-MIG-017` (removal control); `TC-MIG-032` asserts the human stream names every skip |
| TR-2 | The delivered `TC-MIG-007` expectation (unmapped-only exits 0) is re-pinned incorrectly, hiding a real regression | `TC-MIG-022` asserts the **new** refusal and names every admitted source and unmapped name; the mapping-stage disclosure is `TC-MIG-042` (AC-F1-3); the reversal is declared against DEC-3 in §3.5 P-12 |
| TR-3 | The golden is regenerated wholesale and masks a mapping change | `TC-MIG-035` compares the `provider` branch and `mapped`/`unmapped` against the **delivered** golden and limits the new goldens to the recorded extensions; the delivered pair is never a regeneration target, and only the new files are produced once and reviewed |
| TR-4 | The 75,217-byte hook shape is approximated and the size claim becomes vacuous | `TC-MIG-026`/`TC-MIG-041` assert exact byte and line counts and line 133 before running; a declarative twin and a large static fixture isolate the reason from the size |
| TR-5 | A `--file` value widens the read set | `TC-MIG-023` asserts an empty listing and one read per named file; `TC-MIG-024` asserts zero filesystem operations for a non-basename; the journal-path containment assertion runs after every case |
| TR-6 | A test reads a real home, making the suite host-dependent | Injected `homeDirectory`; every path under `tmp/tmpdir`; the journal-path containment assertion; `TC-MIG-041` containment; no `$HOME` in any fixture |
| TR-7 | The credential scan is vacuous | `TC-MIG-030` runs the scanner over its own planted canary and asserts the non-credential visibility control |
| TR-8 | The structure scan is vacuous | `TC-MIG-029` runs the planted-control arm for every needle class and asserts the declared allowance |
| TR-9 | Doc-conformance pins prose too tightly or not at all | `TC-MIG-033` pins only the AC's phrases plus explicit stale arms; the fail-by-name arm proves the check fires; phase-7 prose is DOD-6 evidence |
| TR-10 | The re-pin of the help/reference strings drifts between the two help entries and the page | `TC-MIG-037` asserts both entries and the page against the same pinned strings |
| TR-11 | A `line` member appears on a non-grammar skip (`0`, `null`, or a fabricated number) | `TC-MIG-025` and `TC-MIG-039` assert the member's **absence** for `no-source`, `unreadable-source` and `oversized-source` |
| TR-12 | Determinism is claimed but a hash-ordered map or a second read hides inside | `TC-MIG-034` compares three repeats, two trees and three flag permutations byte-for-byte, and counts reads per source |
| TR-13 | The removed mapping-stage refusal is re-introduced or the flag source is skipped, contradicting DEC-11 | `TC-MIG-042` asserts an admitted source at exit 0 with the name in `unmapped`, no literal in any surface, and the `no-mappable-source` arm only when nothing maps |
| TR-14 | A name declared twice is dropped, overwritten by the later declaration, or duplicated in `mapped` | `TC-MIG-043` asserts exactly one entry with the first source's literal, the later source's other name still mapped, and no error |
| TR-15 | An every-named-file-absent selection is misclassified as the run-level `no-source` instead of `no-mappable-source` | `TC-MIG-025` arm 5 asserts the non-empty selected set, both named skips and the `no-mappable-source` identity |
| TR-16 | The 64-source clean arm reuses the all-unmapped fixture, so the arm silently becomes a refusal and the count-cap proof is lost | `TC-MIG-027` splits the fixtures: A (64 sources that map) for the clean exit-0 arm, B (65 sources that map nothing) for the `no-mappable-source` arm, with C/D for the hook count |
| TR-17 | Containment is asserted in a way that contradicts symlink following, or a `--file` value escapes through a segment | `TC-MIG-024` follows a symlink placed inside the directory at its constructed path and refuses every separator/`..`/absolute value with zero filesystem operations (NFR-8, A-6) |

### 8.2 Assumptions

- **TA-1**: The delivered `readProviderMigrateSources` seam is the selection/read injection point the spec names (`packages/adapters/src/file/provider-migrate-source.ts`), so a single recorded fact source covers the reader, the parser and the command without stubbing the decision.
- **TA-2**: "Nothing is written" is observable as (a) the target path absent, (b) the `.jaiship` directory absent where it was absent before, and (c) a tree snapshot (relative path, mode, mtime, digest) equal before and after.
- **TA-3**: Fixtures are data modules materialised into a scratch root; a fixture is never read from the repository at an operator path.
- **TA-4**: The `provider` branch, `mapped` and `unmapped` are the stable compatibility surface; the header and `sources[]` are the declared extensions. Nothing else is compared to the delivered output.
- **TA-5**: The hook's first offending line is 133 and the eight profile first-offending lines are 11, 13, 13, 22, 27, 31, 40, 45, as the spec records; the fixtures reproduce those numbers synthetically, and no case reads the reference host.
- **TA-6**: The repository's `pnpm check` (with `TMPDIR=$PWD/tmp/tmpdir`) is the aggregate gate; a narrow `bun test` run is an iteration aid, never a completion claim.

### 8.3 Open Questions and Interpretations

None blocks the plan; each is recorded so a reviewer can reject the interpretation rather than discover it in code.

| ID | Question / interpretation | Disposition | Blocking |
|---|---|---|---|
| OQ-T1 | Does a partial `--write` create a missing parent directory? Spec F-7 states the write and the refusal's "no directory", but not the positive parent case. | The positive arm asserts the delivered create behaviour at the checkout root; only the refusal arm asserts the absence of a directory. If the owner wants "never create a directory", that is a one-line change to `TC-MIG-031`'s positive arm. | No |
| OQ-T2 | Which of the two guides carries which required phrase? AC-F9-1 names the statements, not the pagination. | The four intent classes and the `provider simulate --fixture` proof are pinned on the declared pair collectively; the bound values and the hook procedure on the hook guide; the per-source verdict sentence on the parks guide, following spec §22. | No |
| OQ-T3 | How exact must the diagnostic and summary sentences be? §16.1 gives shapes with "e.g.". | Tests assert membership of the pinned members (line prefix, path, reason, `at line <n>`, identity, counts) and never a whole-sentence template. | No |
| OQ-T4 | With 65 profiles **and** a hook, is the hook also skipped by the source-count cap? | Yes: selection order is profile sources then the hook (F-3, §23), so the 66th selected source is skipped `oversized-source` naming the count bound. `TC-MIG-027` pins both the 65-source and the 65-plus-hook arms. | No |
| OQ-T5 | Is `no-source` a skip reason or a whole-run reason (or both) after the change? | Both, with the scope named in the verdict: a named absent `--file` is a skip; an empty selected set is a whole-run refusal (Appendix A). `TC-MIG-025` and `TC-MIG-040` pin each scope. | No |
| OQ-T6 | The delivered-parity clause reads as a comparison to the delivered command, which no longer exists after the change. | Converted to a tree invariant over the committed delivered golden plus the new golden (`GAP-T2`, `TC-MIG-035`), never a base-branch diff. | No |
| OQ-T7 | AC-F1-1 asks for "byte-identical stdout" when the dynamic file is first, middle and last, but changing its sorted position requires changing its basename, and the basename appears in every surface. | The dynamic basename is normalised to `<dynamic>` before the byte comparison, so the claim is "identical in everything except the path the AC itself varies". A literal comparison is impossible without that normalisation; an implementation that reorders output, changes a mapped name or moves the skip line still fails. Spec v1.1, v1.2 and v1.3 state the normalisation in AC-F1-1, so this is no longer a reinterpretation. | No |
| OQ-T8 | When one source declares the same name twice (for example `ADOS_ZAI_BUFFER_SECONDS=1800` and `=7200` in one file), which declaration wins? F-1 fixes only the across-source rule (first in selection order). | Out of scope and not pinned: RSK-10 is about two admitted **sources**, and the delivered per-file behaviour is retained. `TC-MIG-043` uses one declaration per source; an intra-file duplicate is not asserted, so an implementation that keeps the delivered behaviour passes. If the owner wants it pinned, it is an arm added to `TC-MIG-043` against the delivered rule. | No |

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.0 | 2026-12-05 | @test-plan-writer | Initial test plan for GH-375 (M4-S17): 26 new cases (`TC-MIG-016`..`TC-MIG-041`) covering all 17 acceptance criteria, the re-pinned delivered cases and unmoved pins named in §3.5, the 33-row re-pin inventory, the mutation-control table, the fixture and fact-source design, the Definition-of-Done mapping, and the seven recorded interpretations (OQ-T1..OQ-T7). |
| 1.1 | 2026-12-05 | @test-plan-writer | DoR iteration 1 remediation (findings 1, 2 blocking; 3, 5, 6, 8 and the test-plan halves of 5/6). P-11 and the `TC-MIG-006` `yes` arm now pin the DEC-11 disclosure (admitted source, name in `unmapped`, exit 0 with another mapping name, `no-mappable-source` only when nothing maps) and `TC-MIG-042` owns AC-F1-3. P-15 no longer regenerates the delivered golden pair, which stays the unmoved control; the new per-source clean/partial/refusal goldens are new files. P-34 records the `TC-MIG-013` `:<line>` → `at line <n>` move. `TC-MIG-025` arm 5 adds the every-named-file-absent `no-mappable-source` classification. `TC-MIG-043` adds the RSK-10 first-declaration-wins case. The AC matrix is 18 rows, the case count is 28 (`TC-MIG-016`..`TC-MIG-043`), and the refusal "stdout" wording now distinguishes human from `--json`. Added OQ-T8. |
| 1.2 | 2026-12-05 | @test-plan-writer | DoR iteration 2 remediation (blocking finding 15; same pass findings 19, 20, 21 and the §7 sentence of 22). `TC-MIG-027` and P-8 split the count fixtures: A (64 sources that map) is the clean exit-0 arm; B (65 sources that map nothing) is the `no-mappable-source` arm whose 65th source is skipped by count and unread; C (64 + hook) is partial and D (65 + hook) names both count skips. `TC-MIG-030` scans both credential canaries across the clean, partial and total-refusal verdicts, including the single refusal summary. `TC-MIG-024` adds the NFR-8 symlink arms (discovered and `--file`, followed at the constructed path) and keeps the syntactic refusal of separator/`..`/absolute values. `TC-MIG-025` arms 3 and 4 and `TC-MIG-026` assert their skips from the single refusal summary, since a total refusal emits no report; arm 3 keeps the declared-directory path shape and arm 4 the bare-basename shape, and both pass `--hook <absent-path>`. §7 now follows the plan's phase order and declared red windows. Fixture inventory updated (bounds A/B/C/D, the two missing module names). Case count stays 28 and the AC matrix 18. |
| 1.3 | 2026-12-05 | @test-plan-writer | DoR iteration 3 remediation (blocking finding 28; same pass 29, 30, 31, the test-plan halves of 32 and 35, and 36, plus the condensed rows of 14, 16 and 27). `TC-MIG-030` replaces the invented non-suffix name with `GITHUB_ACCESS_TOKEN` (`_ACCESS_TOKEN`), so both credential names are inside the seven delivered suffixes and both are classified before their values; the clean arm asserts the `{name, target}` reference and the value's absence. The binding is spec **v1.2**; AC-F2-1 (`TC-MIG-035`), AC-F2-2 (mapped-name Given), AC-F4-1 (`TC-MIG-027`), AC-F8-1 (clean/partial versus total refusal), AC-NFR1-1 (duplicate clause removed), AC-NFR7-1 (replay owned by `TC-MIG-022`), DM-4, NFR-5, NFR-7 and DOD-5 are restated from the ACs. `TC-MIG-024` arms 5–7 now run on the real scratch tree with a real symlink through the delivered counting wrapper, with the unique-name precondition and the split `mapped`/proposal oracle. `TC-MIG-025` arms 3–5 read skips from the summary with the hook excluded by precondition; `TC-MIG-032` declares the all-unmapped fixture and, as corrected in v1.4, asserted a single-line refusal diagnostic rather than the delivered two-line carrier. `TC-MIG-043` asserts `{name, target}` in `mapped` and the literal in the proposal; `TC-MIG-017` drops the RSK-10 claim now owned by `TC-MIG-043`. Residual selection-vocabulary phrases and the credential-suffix count are corrected; §7's page-pin list is placed in phases 4–5. Case count stays 28 and the AC matrix 18. |
| 1.4 | 2026-12-05 | @test-plan-writer | DoR iteration 4 bounded correction (blocking finding 37; same pass 38). `TC-MIG-032`'s total-refusal expectation now asserts the delivered failure diagnostic: the brand-prefixed identity line `<binary>: provider.migrate.refused` and exactly one `summary:` line on the diagnostic stream, in human mode and under `--json` alike, with `error.code` asserted on the envelope and the `summary:` line carrying the reason, paths, reasons, lines and all-unmapped names; the false single-line claim is removed. Its mutation note now fails a `migrate …` report family or a second `summary:` line. `TC-MIG-025` arm 4 says AC-F8-1 permits no report line family beside the single summary. The §3 coverage paragraph is restated from the §3.1 rows: `AC-NFR7-1` by five, `AC-F2-3` by four, `AC-F1-1` and `AC-F4-2` by three, seven criteria by two, and seven by one. No other assertion changed; 18 AC rows and 28 cases. |
| 1.5 | 2026-12-05 | @test-plan-writer | Code-review iteration 1 remediation (F-1, F-2, F-3, F-4, F-5, F-6, F-7, F-11, F-13, F-14, F-15, F-16), bound to spec **v1.3**. `TC-MIG-030` requires the three composed arms through `createConfigProgram` + `runCli` (never the parser seam), the skip at `shell-construct` line 3, and both canaries on every surface including the skip line, partial summary, header and written document. `TC-MIG-032` adds per-source `migrate sources:` parity, `mapped`/`unmapped`/`wrote` lines (restoring the deleted golden-suite parity), a one-per-skip line count, the `--write` `migrate wrote:`/header parity and the declared-bound `summary`. `TC-MIG-037` adds steps 2–7: missing-value `fallback.invocation`, help/M1/registry exact strings, the nine reasons, the `--file`-on-six-siblings refusal and the re-pinned ordinal `The provider family is the thirtieth prompt-required command family` (new P-35). `TC-MIG-027` adds partial over-cap fixtures E1–E3 (262,145 bytes, 2,001 lines, 65th selected beside a mapped source) asserting the bound `summary` on the `migrate skipped:` line, partial summary, `# sources skipped:` header, `--json` row and written header, and tightens the bound-flag arm to `fallback.invocation` with zero reads/listings; the partial goldens are re-pinned. `TC-MIG-018` replaces the tautological partition with a row-count and skipped-count oracle; `TC-MIG-016` counts skip lines. `TC-MIG-042` adds the `toString`/`__proto__` arm (typed verdict, never `fallback.internal`); `TC-MIG-025` adds the partial missing-directory notice arm; `TC-MIG-022` adds the zero-assignment arm and `TC-MIG-032` the well-formed partial summary. `TC-MIG-033` replaces the common-word pins with procedure-only fragments and a delete-the-procedure control. DM-2/DM-5/NFR-5 and the AC-F4-1/AC-F4-2/AC-F8-1 rows carry the skip `summary`. §10 records the delivered state and the pending remediation arms. 18 AC rows and 28 cases unchanged. |
| 1.6 | 2026-12-05 | @test-plan-writer | Post-code-review-iteration-2 amendment (F-19, F-21, F-26), no AC or case count change. **F-19:** `TC-MIG-042` adds arms 5 and 6 — a derived `__proto__` path segment from `OC_ADOS_MODEL_PROFILE=__proto__` and from the agent token in `OC_ADOS_AGENT___proto___MODEL=bar`. In arm 5 the profile literal is a value and still maps, so the run exits 0 in both variants while the derived agent-model name is `unmapped`; in arm 6 the name is `unmapped`, with exit 0 beside a mapped companion and `no-mappable-source` alone. Neither arm may end as `fallback.internal`/exit 2, and both carry an `Object.prototype` own-property snapshot before/after proving no `seats`/`model` mutation; the direct six-name arm 4 is kept and restated as the delivered one-source/`--json` shape. **F-26:** `facts.ts` is removed from §2 and §6.3, §6.2 now states that phase 6 deleted the shared `recordedMigrateFacts`/`expectInside` module and the behaviour suite uses its own inline recorder, the fixture list and execution log name E1–E3 (three fixtures), `TC-MIG-042` arm 4, `TC-MIG-037` step 2 (identity/message only; the journal is `TC-MIG-024`'s) and `TC-MIG-027` E2/E3 (four non-written surfaces, with E1 and `TC-MIG-031` owning the written header) are reconciled with the delivered shapes. **F-21:** §10 records the phase-6 remediation result (commit `dce7bcae8`: 223 pass / 0 fail targeted; post-commit affected battery 13,862 pass / 4 skip / 0 fail) and keeps the F-19 arms pending; the phase-9 aggregate is not claimed. |
| 1.7 | 2026-12-05 | @test-plan-writer | Correction after the F-31 fix (commit `a246fbdc3`), no AC or case count change. `TC-MIG-042` **arm 6** now declares `OC_ADOS_MODEL_PROFILE=zai` beside `OC_ADOS_AGENT___proto___MODEL=bar`, so the derivation reaches the agent-token guard: the declared profile maps (`base: zai`), the derived agent-model name is disclosed `unmapped` and emits no target, and the run exits **0** in both the companion and companion-less variants — it is no longer a `no-mappable-source` arm. The arm asserts no `__proto__` key or target, no `fallback.internal`/exit 2, an unchanged `Object.prototype` snapshot, and that removing the agent-token guard fails it. Arms 4 and 5, the 18 AC rows and the 28 cases are unchanged. |
| 1.8 | 2026-12-05 | @test-plan-writer | Closes code-review iteration 4 F-41 (and the plan-side residuals of F-35b/F-35c). Bound to spec **v1.5**: §1 and §2 now cite v1.5 and **DM-1..DM-8**; the AC-F1-3 row gains the derived-prototype-key clause, the AC-F5-1 row the no-observable-mutation clause, the NFR-2 row the own-property/shared-state clause, and §3.2 gains a **DM-8** row. `TC-MIG-042` arm 4 is now **seven** direct prototype names (adds `prototype`) with the `toString=x`-only variant, and it is removed from the `Object.prototype` snapshot step. Two delivered arms are described: **arm 7**, the table-driven F-32 cells (constructor and prototype in both derived positions, plus the ordinary control, one snapshot around the loop), and **arm 8**, the F-33 hostile-table `buildProviderMigrationProposal` seam with own-property descriptor reads and the same no-mutation oracle. The notes record that arm 6's precondition is now satisfied and that the constructor/prototype/setPath semantics are pinned, closing the iteration-3 items. The related-ID set and the index/automation rows gain AC-F5-1, DM-8 and NFR-2; the fixture row names the cells and hostile table; §10 records arms 5–8 as delivered (78 pass / 0 fail unmutated, per review iteration 4) rather than Pending. The v1.6 revision row is restored and v1.7 carries the arm-6 correction. 18 AC rows and 28 cases unchanged. |

## 10. Test Execution Log

Populated during execution. Every row names the case, the run date, the result and the evidence (command and captured log path).

| TC ID | Run Date | Result | Notes |
|---|---|---|---|
| — | 2026-12-05 | Delivered | Plan phases 1–5 delivered at head `174ad6160`; code-review iteration 1 verified the targeted suites green (697 tests across nine suites) with `pnpm typecheck`, `pnpm check:boundaries`, biome, doc-distribution, vocabulary-prose, help-guide-coverage, changeset-precheck and the forbidden/privacy-literal checks clean. The full `pnpm check` battery and `./scripts/lint-commit-range.sh --base main-tools` remain quality-gate (phase 9) evidence. Source: `code-review/review-iter-1.yaml`. |
| TC-MIG-016..043 (delivered subset) | 2026-12-05 | Green (review-verified) | The three-way verdict, per-source rows, `--file` containment, the size-first 262,144-byte cap, static parsing, the credential firewall and the delivered golden pair were reproduced through the composed handler and the real binary. F-1, F-2, F-3 and F-6 are coverage gaps, not behavioural defects. |
| TC-MIG-030 (three composed arms), TC-MIG-032 (full), TC-MIG-037 (steps 2–7), TC-MIG-027 (E1–E3 and the tightened flag arm), TC-MIG-018 (count oracle), TC-MIG-016 (skip-line count), TC-MIG-042 (arm 4), TC-MIG-025 (arm 6), TC-MIG-022 (arm C), TC-MIG-033 (strengthened pins) | 2026-12-05 | Green | Plan phase 6 remediation (commit `dce7bcae8`): **223 pass / 0 fail** targeted; the post-commit full affected battery ran **13,862 pass / 4 skip / 0 fail**. This row does not claim the phase-9 aggregate battery or the branch-range commit-message gate, which remain quality-gate evidence. |
| TC-MIG-042 arms 5–8 (derived `__proto__` profile literal and agent token, F-32 prototype-key cells, F-33 hostile-table builder) | 2026-12-05 | Green | Delivered; code-review iteration 4 measured **78 pass / 0 fail** unmutated over the four migrate suites. Arm 6 reaches the agent-token guard (the declared profile maps) and fails alone under the pre-fix builder (the prototype gains `model`) and under the removed token check; the four F-32 cells each observe their own key and position under the per-cell mutant matrix; the F-33 builder arm fails alone under a reverted `setPath`, an assignment write, an inherited read and a leaf written by assignment. This row does not claim the phase-9 aggregate. |
| Per-plan-phase pm-notes evidence | — | PM-owned | One `notes:` entry per plan phase naming the phase id, commit hash and test result (F-13) is added by the PM in `chg-GH-375-pm-notes.yaml`; this log does not substitute for it. |
