---
change:
  ref: GH-375
  type: feat
  status: Proposed
  slug: provider-migration-robustness
  title: "M4-S17: Provider migration robustness — real legacy inputs (M4)"
  owners: ["Juliusz Ćwiąkalski"]
  service: "delivery-os provider policy: the one-time legacy provider migration's per-source verdict, explicit profile selection, and declared read bounds"
  milestone: "M4: Jaiship-native delivery"
  labels:
    - provider
    - migration
    - cli
    - robustness
    - selection
    - bounds
    - security
    - m4
  version_impact: minor
  audience: internal
  security_impact: low
  risk_level: medium
  dependencies:
    internal:
      - "delivered legacy migration: the bounded assignment-only reader, the name-first credential firewall, the literal-to-literal mapper, the proposal builder, and the whole-run refusal `provider.migrate.refused` (GH-350, TDR-0061)"
      - "delivered result contract: the data-bearing success envelope, the `exitProjection` hook, and the single projection module that is the only holder of exit literals (TDR-0005)"
      - "delivered provider configuration: the project-committed layer and the delivered proposal validator and schema gate (GH-223, GH-374)"
      - "delivered offline replay `provider simulate --fixture`, the proof step the conversion procedure names (GH-350)"
      - "TDR-0087, authored in this change: the scoped supersession of TDR-0061 C-3 that authorises a per-source verdict"
      - "the recorded GH-374 migration evidence and the owner disposition of 2026-11-20 (the migrator is not extended to parse shell; the hook is retired rather than migrated)"
    external:
      - "none added; the migration reads local files only and is hermetic"
---

# CHANGE SPECIFICATION

> **PURPOSE**: Make the one-time legacy provider migration consume the legacy inputs that actually exist on a delivery host — by isolating each selected source so one dynamic file no longer costs the static ones, by letting an operator name the profile files to migrate, by declaring a byte bound that admits the shipped hook as data, and by turning every refusal into a complete, content-free verdict — while parsing stays static and nothing is ever executed (F-1, F-2, F-5, NFR-2, NFR-4).

## 1. SUMMARY

`provider migrate legacy` is delivered, correct in what it reads, and unusable on the host it was built for. It refuses the whole run at the first source it cannot read: the shipped pre-iteration hook is 75,217 bytes against a declared 65,536-byte read bound, and the shipped profile directory uses `source`, parameter-expansion guards, and conditionals, so the directory is all-or-nothing and one dynamic file blocks every static one. The command cannot be told which profile files to migrate. On the reference host the delivered command therefore produces no verdict about anything: the operator learns one reason, about one file, and nothing about the rest.

This change makes the unit of refusal the **source**, not the run. Each selected source is read once, within declared caps, and is either **admitted** (its recognised names mapped, its unrecognised names disclosed `unmapped`) or **skipped** with its path, one reason from a closed set, and the line where the grammar located the construct — never its content. The verdict is three-way: a clean run exits 0; a run with at least one admitted and at least one skipped source returns the proposal and the report as data and exits 1 through the delivered data-dependent exit projection; a run with sources and nothing mappable refuses the whole run as `provider.migrate.refused (no-mappable-source)` naming every skipped source, and writes nothing. `--file <name>` is added so an operator can name the profile files that are declaratively expressible. The byte bound rises to 262,144 (256 KiB) so the shipped hook is read as data and refused for what it is — a program (`shell-construct`) — instead of for its size, while the 2,000-line and 64-source caps stand and no operator bound flag is added. Parsing stays static: nothing is executed, sourced, word-split, or evaluated. The operator guide gains the executable conversion procedure for a dynamic profile (which intent to carry: seats, chains, peak windows, budgets) and how to prove it with `provider simulate`.

The governing decision is TDR-0087, which supersedes TDR-0061 C-3 (and its restatements) by scoped supersession and leaves every other clause of TDR-0061 standing.

## 2. CONTEXT

### 2.1 Current State Snapshot

- **The migration refuses the run.** `provider migrate legacy` reads each present legacy source once under three declared caps, parses it under an assignment-only grammar, maps recognised names literal-to-literal, and validates the aggregate proposal before emitting it. Any construct outside the grammar, any unreadable path, and any cap violation refuses the **whole run** with `provider.migrate.refused`, one closed reason, and the source path and (where the grammar located it) the line. No proposal exists beside a refusal and no file is written (TDR-0061 C-3, delivered).
- **Three flags, no selection.** The invocation grammar accepts `--profiles-dir <dir>`, `--hook <path>`, and `--write`, and refuses every other flag with the message `migrate legacy accepts only --profiles-dir, --hook and --write`. `--profiles-dir` is all-or-nothing: every `.sh` file in the directory is selected, sorted, and there is no way to name a subset or a single profile.
- **Three declared caps.** `PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 65536`, `PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000`, `PROVIDER_MIGRATE_MAX_SOURCES = 64`. The byte cap is checked from the stat entry before the text is allocated, so an oversized path is refused without its content being read. A source over any cap is refused, never truncated.
- **The shipped inputs exceed the bound by construction.** The installed pre-iteration hook on the reference host measures 75,217 bytes and 1,672 lines at the configuration repository's tip of 2026-11-23; each of its eight most recent revisions (2026-10-30 to 2026-11-23) is between 72,830 and 75,298 bytes and between 1,631 and 1,674 lines. The byte cap — not the line cap — is what blocks it, by 9,681 bytes at the measured tip.
- **The shipped profile directory is dynamic.** On 2026-12-05, with the byte cap raised and the grammar unchanged, the delivered parser classified 9 of 9 legacy sources as skipped and 0 names as mapped on the reference host: the eight profile files as `dynamic-value` (first offending lines 11, 13, 13, 22, 27, 31, 40, 45) and the hook as `shell-construct` at line 133. A line census under the parser's own expressions counts, across the eight profile files, 112 static assignments against 95 dynamic-valued assignments and 29 dynamic non-assignment lines; two files hold no static assignment at all.
- **The refusal identity is complete and typed.** `provider.migrate.refused` is a `provider`-domain, `user`-category, non-retryable identity with consequence `not_landed`, projected `user-validation` to exit 1, with the remediation hint "Read the named reason, file, and line; hand-author the policy, or correct the source and re-run." Its closed reason set has eight members: `no-source`, `unreadable-source`, `oversized-source`, `shell-construct`, `dynamic-value`, `target-exists`, `proposal-invalid`, `no-checkout`.
- **A data-bearing exit-1 verdict already has a carrier.** A command definition may declare `exitProjection(data, brand)`: a negative verdict with data present is still a success envelope, and only the exit number comes from the projection. Handlers never choose an exit literal; the projection module is the only module permitted to contain exit digits (`success` 0, `user-validation` 1, `platform-provider` 2, `attention` 1).
- **The proposal and `--write` are one-shot and create-only.** The proposal is a reviewable document with a header naming the sources read, the sources absent, and the unmapped names. `--write` creates the project-committed document only when it does not exist; an existing document refuses `target-exists` and is never modified; no git checkout refuses `no-checkout`.
- **The evidence and the disposition exist.** The GH-374 change recorded the reference host's two whole-run refusals and the owner's 2026-11-20 disposition: the migrator is not extended to parse shell, policy is authored declaratively from the legacy files' intent, the hook is retired rather than migrated, and the migrator gaps are tracked as this story. TDR-0087 is the record authored in this change.

### 2.2 Pain Points / Gaps

- **One dynamic file costs every static one.** `--profiles-dir` selects the whole directory and the first refusal ends the run, so a directory with one `source` line yields no mapping for the files that are plain assignments.
- **The operator cannot narrow the input.** There is no way to name the profile files that are declaratively expressible; the only available action is to edit or move files outside the tool.
- **The bound is wrong about the file it blocks.** The shipped hook is refused `oversized-source`, which tells the operator to make a program smaller rather than to declare the policy and retire the hook. The remedy the refusal names does not fit the problem.
- **A refusal is not a verdict.** The operator learns one reason about one source and nothing about the others, so the remedy list (what to declare, what to retire) has to be rediscovered by repeated runs.
- **A partial result has no representation.** The delivered contract can express "clean" and "refused", not "these mapped and those did not", so a run that could be useful must instead be nothing.
- **Nothing states what to do with a dynamic profile.** The guides describe the grammar; they do not state which intent (seats, chains, peak windows, budgets) to carry into `provider.profiles`, nor how to prove the declared policy reproduces the legacy behaviour.

## 3. PROBLEM STATEMENT

Because the legacy migration classifies a **run** rather than a **source** — refusing everything at the first unsupported construct, offering no way to name the profile files to migrate, and declaring a byte bound that the shipped hook exceeds by construction — an operator on a real delivery host cannot migrate the legacy inputs that exist, cannot obtain a verdict about the static files beside a dynamic one, and is told the wrong reason for the hook, resulting in a migration that is unusable exactly where it is needed and a manual conversion with no accounting of what was and was not carried.

## 4. GOALS

- **G-1**: Each selected source is read and classified on its own; a skipped source is reported by path, closed reason, and (where the grammar located it) line, and never aborts another source.
- **G-2**: The verdict is complete and three-way: clean exits 0; partial returns data and exits 1 through the delivered exit projection; sources with nothing mappable refuse whole-run with one new closed reason, naming every skipped source, and write nothing.
- **G-3**: `provider migrate legacy` accepts an explicit profile-file selection, so an operator can migrate the declaratively expressible profiles without editing the directory.
- **G-4**: The declared read bounds admit the shipped hook as data, so it is refused for what it is (a program) rather than for its size; an over-cap source is skipped naming the source and the bound and is never truncated; no operator bound flag is added.
- **G-5**: Parsing stays static on every path: nothing is executed, sourced, word-split, evaluated, or read from the environment.
- **G-6**: The credential firewall is unchanged and covers the new skip surface: no credential value reaches any output.
- **G-7**: The operator guide states what to do when a profile is dynamic — which intent to carry into `provider.profiles` and how to prove it with `provider simulate` — and states the executable procedure for a hook that cannot be migrated.
- **G-8**: Everything the delivered behaviour does correctly is preserved: a clean run on the same inputs produces the same proposal, the delivered reasons keep their meaning, the identity keeps its category, consequence, and projection, and no exit literal or new identity is added.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|--------|--------|
| Sources skipped because another source was refused | 0 (the AC-F1-1 mixed directory) |
| Verdict rows per selected present source | exactly 1 |
| Partial verdict | exit 1 with the proposal and report present, and no error identity |
| Clean run | exit 0; the same mapped names, targets, and `provider` branch as the delivered command on the same inputs, with every source named individually in the header and report |
| Report and header name each source | every admitted source by path, every skipped source by path with reason and (for a grammar reason) line; zero aggregate-only statements |
| Exit digit literals added outside the projection module | 0 |
| Error identities added | 0 |
| Credential canary strings in stdout, stderr, the envelope, the diagnostic lines, or a written document | 0 |
| Legacy files executed, sourced, or word-split | 0 |
| A fixture of the shipped hook's shape refused for size | 0 |
| A fixture of the shipped hook's shape refused `shell-construct` | 1 |
| Reads or writes outside the declared profiles directory caused by a `--file` value | 0 |
| Refusals that emit a proposal or write a file | 0 |
| Byte differences between paired runs on identical sources, and on a reordered or repeated `--file` set | 0 |
| Closed refusal reasons after the change | 9 (8 delivered + `no-mappable-source`) |
| Closed read caps after the change | 3, with exactly one value moved (bytes 65536 → 262144) |

### 4.2 Non-Goals

- **NG-1**: The grammar is not extended. A dynamic value, a `source` line, a command substitution, and a conditional stay refused. Line-level disclosure (skipping the offending line and keeping the file's static assignments) is explicitly excluded, because an assignment inside an `if` or `case` block would then read as unconditional.
- **NG-2**: No execution, sourcing, shell parsing, environment read, word splitting, glob expansion, or network call is added on any path.
- **NG-3**: No new error identity, event code, announcement code, state record kind, schema identifier, envelope key, or exit literal is added. One closed reason is added to the existing identity.
- **NG-4**: No operator flag raises or overrides a read bound. The bound is a property of the reader, declared once and tested at its edges.
- **NG-5**: `--write` is not given merge semantics. It stays create-only, and a partial write is completed by hand.
- **NG-6**: The committed provider policy, the provider engine, chain resolution, quota evaluation, parks, profiles, watching, simulation, and every other provider subcommand are not edited.
- **NG-7**: The reference host's profile set is not made mappable. The change makes its verdict complete and honest; the reference host still maps nothing, and the conversion guide is its bridge.
- **NG-8**: The GH-374 evidence artifact is historical record and is not rewritten.
- **NG-9**: TDR-0061 is not edited. Its status and file stand; TDR-0087 records the scoped supersession.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | Per-source isolation with an accounted-once, content-free verdict | The blast radius of a refusal must be the source whose meaning is self-contained, and no selected source may be silently omitted |
| F-2 | Three-way verdict: clean, partial (data at exit 1), total refusal | A partial result must be representable and must never read as success |
| F-3 | Explicit `--file` profile selection by bare basename, bounded and deterministic | An operator must be able to migrate the declaratively expressible profiles without editing the directory |
| F-4 | Declared read bounds that admit the shipped hook as data, never truncating and never a knob | A cap bounds the read; it does not encode an expectation about file shape, and an operator flag is more surface than a declared cap |
| F-5 | Static parsing only on the skip path as on every path | An importer of shell must not become a shell |
| F-6 | The credential firewall, extended to skip entries and the proposal header | A new output surface is a new place a value must never appear |
| F-7 | `--write` on a partial verdict: create-only, header names every skipped source, exit 1 | The written document must carry the partial state, and the create-only slot must remain the operator's reviewed artifact |
| F-8 | The total verdict in the human diagnostic stream and in `--json` data | An operator acts on what the verdict names; a machine consumer reads the envelope |
| F-9 | A documented, executable conversion and proof procedure for dynamic profiles and the hook | A refused source must come with a next action that is more than "edit the file" |

### 5.1 Capability Details

**F-1 — Per-source isolation.** A **source** is one legacy profile file or the hook. A source is **selected** when the tool discovers it (every `.sh` file of the profiles directory, sorted, and the hook at its derived default path) or the operator names it (`--profiles-dir`, `--hook`, `--file`). Each selected present source is read at most once, within the declared caps, and is **admitted** when it lies entirely inside the grammar; its recognised names are mapped and its unrecognised names are disclosed `unmapped` by name. A recognised name whose literal is not mappable for its target — the mapping table's flag name whose literal is not one of its accepted literals — is likewise disclosed `unmapped` by name and omitted from the proposal (DEC-11, AC-F1-3); it ends neither the source nor the run, and only the name is emitted, never the literal. The mapping's data-derived path segments are the per-agent model address's profile literal, its lowercased agent token, and the credential reference name derived from a credential-shaped variable name. A profile literal or agent token that is a prototype key — `__proto__`, `prototype`, or `constructor` used as a path segment — is not a valid derivation target: the name is disclosed `unmapped` by name and omitted, the source stays admitted, and the run keeps its typed verdict; it never ends in an unclassified internal fallback (DM-8, AC-F1-3). A credential reference that derives a prototype key is pre-existing behaviour, unchanged by this change and accepted as a documented limitation: it mutates no shared object, and the emitted proposal is refused as the typed `provider.migrate.refused (proposal-invalid)` by the delivered validator — never an inherited-property traversal and never an unclassified internal fallback (DM-8; no new acceptance criterion). Path construction is own-property-safe: every node is created and read as an own property, and no parsed name or value can create or traverse an inherited property, so no input can write onto `Object.prototype` or any other shared object (DM-8, NFR-2, AC-F5-1). Every other selected present source is **skipped** and recorded with its resolved path, exactly one reason from the closed set (DM-3), and — only when the grammar located the construct — the line number. A skip entry never carries content: not a line of text, not a value, not a fragment of a name beyond the source path. A skipped source never aborts another source and never changes another source's mapped names. A name declared by more than one admitted source is carried once, from the source that comes first in selection order (profiles in sorted basename order, then the hook); the later declaration is not repeated and is not an error. A kind that yields no present source — an absent or empty profiles directory, an absent hook — is reported `absent` as one row for that kind, so a machine with only one of the two source kinds still produces a clean verdict. The report contains exactly one row per selected present source, and the union of present rows and absent-kind rows is disjoint.

**F-2 — Three-way verdict.** The verdict is a function of the selected set, not of the first failure. `exit 0` is returned only when at least one source is admitted, no source is skipped, **and** at least one name is mapped. A run with at least one admitted source, at least one skipped source, and at least one mapped name is a **partial verdict**: it returns the validated proposal and the report as data in a success envelope — every skipped source named with its reason and, when it is an over-cap source, the declared bound it crossed — raises no error identity, and exits 1 through the provider command's existing data-dependent `exitProjection` returning `user-validation`; no exit literal is added. A run in which the selected set is non-empty and no name is mappable — none admitted (including when `--file` is given and every named target is absent, so every named source is skipped `no-source`), or at least one admitted whose names are all `unmapped` — is a **total refusal**: the existing identity `provider.migrate.refused` with the new closed reason `no-mappable-source`, naming every skipped source with its reason and, where present, its line, for a cap skip the declared bound it crossed, and, in the all-unmapped arm, each admitted source and each of its unmapped names (names only, never a value, with every unmapped name named and none truncated), carrying no proposal, and writing nothing. A run in which `--file` named only absent files is therefore `no-mappable-source`, not the run-level `no-source`: the named files were selected, so the selected set is non-empty, and each is named as a `no-source` skip. `no-source` keeps its delivered whole-run meaning and fires only when the selected set is empty: no `--file` was given, the profiles directory is absent or holds no `.sh` file, and the hook is absent. An unlistable profiles directory with no `--file` is a whole-run `unreadable-source` naming the directory, because selection itself failed; with `--file` the directory is never listed, so that condition cannot arise.

**F-3 — Explicit `--file` selection.** `--file <name>` is repeatable and takes a bare basename ending in `.sh`. A value containing a path separator, containing `..`, being absolute, or not ending in `.sh` is not a basename: it is never resolved against the filesystem and never widens the read set; it is refused at invocation (see F-8 and DM-6). The named set is sorted and deduplicated, so flag order and repetition are not inputs and a name given twice is read once. When `--file` is present the profiles directory is **not listed**: the named files are the profile sources, resolved under `--profiles-dir` or under the derived default directory when that flag is absent. When `--file` is absent every `.sh` file of the directory is selected, sorted, as delivered. `--file` selects profile files only: the hook stays governed by `--hook` and its derived default path, and an absent hook is reported `absent` independently of `--file`. When `--file` is present the profiles directory is never itself a report row: the named files are the profile sources, each either present (read or skipped) or absent by name (skipped), so there is no profiles `absent` row on that path. A named file that is absent — including when the resolved directory does not exist — is skipped `no-source`; a named path that exists but is not one readable regular file is skipped `unreadable-source`; neither aborts the other named files. When no profiles directory can be resolved at all (neither `--profiles-dir` nor a derived default exists because the invoking identity declares no prior identity), each named file is skipped `no-source` under its bare basename and the diagnostic names the missing directory declaration. Selected sources count toward `PROVIDER_MIGRATE_MAX_SOURCES` in selection order (profile sources, then the hook): the first 64 are read, and each further selected source is skipped `oversized-source` naming `PROVIDER_MIGRATE_MAX_SOURCES = 64` without being read.

**F-4 — Declared bounds.** `PROVIDER_MIGRATE_SOURCE_MAX_BYTES` is 262,144 (256 KiB); `PROVIDER_MIGRATE_SOURCE_MAX_LINES` stays 2,000 and `PROVIDER_MIGRATE_MAX_SOURCES` stays 64. A source over any cap is skipped, naming the source, the reason, and the bound it crossed in the delivered message shape (`is <n> bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144`, `is <n> lines; PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000`, or `declares more than PROVIDER_MIGRATE_MAX_SOURCES = 64`) on **both** the partial and the total-refusal verdicts — in the `migrate skipped:` diagnostic line, the verdict summary, the proposal header, and the `--json` report row — and its text is never truncated and never emitted. The size check runs from the declared size before the text is allocated, so the raised cap does not allocate a source it will refuse. The effect on the shipped hook is that it is read as data — 75,217 bytes within 262,144 and 1,672 lines within 2,000 — and skipped for its construct, `shell-construct` at its first offending line, with the remedy that follows from the construct. No flag raises or overrides a bound; an unknown flag, including any bound-shaped flag, is refused by the invocation grammar.

**F-5 — Static parsing.** The grammar of TDR-0061 is unchanged and classifies skipped and admitted sources alike: blank lines, `#` comments, and `NAME=value` or `export NAME=value` with a single-quoted, double-quoted, or bare token value. A `source` line, command substitution, conditional, unsupported quoting, or any other statement is refused per source and never executed. The migration never invokes a shell or a child process, never `source`s or evaluates a file, never performs word splitting or glob expansion, never reads the environment, and never contacts the network. The parser and the reader stay free of child-process, shell, `eval`, and `Function` references.

**F-6 — Credential firewall.** The delivered name-first firewall is unchanged: a credential-shaped name is recognised before its value is examined, the remainder of the line is discarded at the parse boundary, and the only representable credential artifact is a literal reference. It extends to the new surface: a skip entry carries a path, a reason, an optional grammar line, and — for a cap skip — the reader's content-free declared-bound summary, and nothing else, and the proposal header names skipped sources by path, reason, and that summary. A credential-shaped assignment is never the cause of a skip, because it is accepted by name before its value is looked at.

**F-7 — `--write` on a partial verdict.** `--write` stays create-only: an existing target refuses `target-exists` and is never modified, and no git checkout refuses `no-checkout`. On a partial verdict it writes the mapped proposal — the proposal is validated first, exactly as delivered — and exits 1; the header names each source read, each source skipped with its reason (`# sources skipped: <path> (<reason>[ at line <n>]); ...`), the absent kinds, and the unmapped names, so the partial state is readable from the committed document and not only from the terminal. With no mappable source it refuses and writes nothing, and creates no target directory.

**F-8 — The total verdict in output.** The report (DM-4) is the machine surface: `--json` returns it as `data.report`. The human diagnostic stream (stderr, delivered as report lines) keeps `migrate sources:` and now names each present source individually with its state (the delivered line named one aggregate row per source kind), adds `migrate skipped:` naming each skipped source with its reason and, where present, its line, and keeps `migrate mapped:`, `migrate unmapped:`, and `migrate wrote:` unchanged. `migrate skipped:` appears only when at least one source is skipped. A total refusal emits a summary naming the identity, the reason, and every skipped source with its reason; a partial verdict's summary names how many names mapped from how many admitted sources and every skipped source. A `--file` value that is not a bare `.sh` basename is refused at invocation as the delivered input refusal `input.value.rejected` with the message pinned in §16.1, before any filesystem read.

**F-9 — Documented conversion and proof.** The operator guides delivered by this change state, for a dynamic profile: which intent to carry into `provider.profiles` — the **seats** (tier, profile, seat name, model, pacing class, capability), the **chains** (declared order and paid-fallback policy), the **peak windows** (entry windows with zone, start, end, buffer, and optional days, and per-profile windows where the policy needs them), and the **budgets** (trailing-day and per-ticket ceilings) — and how to prove the declared policy reproduces the legacy behaviour offline with `provider simulate --fixture <path>`: zero state writes, zero credential reads, zero network calls, and resolve keys matching `provider resolve` for the same facts. For the hook they state the executable procedure: read the skipped reason, declare the hook's intent in the provider branch, prove it with `provider simulate`, and retire the hook from the iteration path. They state that an over-cap source is refused for size and is never truncated to fit, and they carry the new bound values.

## 6. USER & SYSTEM FLOWS

```
Flow 1 — Clean run (delivered mapping and exit, per-source naming)
  provider migrate legacy --profiles-dir ./legacy/profiles
    → directory listed, .sh files sorted, each read once within caps
    → every source admitted → aggregate proposal validated
    → stdout: proposal; stderr: migrate sources/mapped/unmapped
    → exit 0
```

```
Flow 2 — Mixed directory (the ticket's AC1)
  provider migrate legacy --profiles-dir <mixed> --hook <absent>
    → a.sh: skipped dynamic-value at line 11 (path, reason, line; no content)
    → b.sh, c.sh, d.sh: admitted; recognised names mapped, unrecognised disclosed
    → hook: absent (one absent-kind row)
    → stdout: proposal (static files only); stderr: sources + mapped + unmapped
       + migrate skipped: <path>/a.sh: dynamic-value at line 11
    → exit 1 through exitProjection → user-validation; no error identity
    → the skipped file's position in sorted order changes nothing else
```

```
Flow 3 — Explicit selection
  provider migrate legacy --profiles-dir <dir> --file b.sh --file d.sh
    → the directory is never listed
    → b.sh and d.sh resolved under <dir>; sorted and deduplicated
    → verdict over exactly those two profile sources plus the hook kind
    → reordered or repeated flags produce byte-identical output
```

```
Flow 4 — Total refusal (the reference host after this change)
  provider migrate legacy --profiles-dir ~/.ados/config/profiles \
      --hook ~/.ados/hooks/pre-opencode-iteration
    → 8 profiles skipped dynamic-value; hook skipped shell-construct at line 133
    → the selected set is non-empty, nothing mappable → provider.migrate.refused (no-mappable-source)
    → summary names every skipped source and its reason, and every admitted
       source's unmapped names in the all-unmapped arm; no proposal
       (human stdout carries none; --json carries the error envelope); nothing written
    → exit 1 (user-validation)
```

```
Flow 5 — Partial write
  provider migrate legacy --profiles-dir <mixed> --write
    → proposal created; header names each skipped source and its reason
    → exit 1; re-run refuses target-exists (create-only slot consumed)
```

```
Flow 6 — Refused selection value
  provider migrate legacy --file ../other/x.sh
    → input.value.rejected at invocation; no filesystem read; no source selected
    → exit 1
```

```
Flow 7 — Hook procedure (AC2's refusal arm)
  provider migrate legacy ... (the hook is skipped shell-construct / oversized-source)
    → operator reads the reason, declares the hook's intent in the provider branch
    → provider simulate --fixture <fixture> (peak window, quota, budget facts)
    → proof: the declared policy reproduces the hook's admission/park verdict
    → the hook is retired from the iteration path, never migrated and never executed
```

```
Flow 8 — No execution (canary)
  a skipped source contains a command substitution that would create a canary file
    → the file is parsed as data, the construct is refused
    → the canary file is never created; the sourced file is never read
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The per-source read outcome in place of the run-level failure, and the accounted-once, content-free verdict.
- The three-way verdict, its two whole-run refusal triggers, and the data-dependent exit projection for a partial verdict.
- `--file` selection: bare-basename rule, sorting, deduplication, resolution under the declared directory, and its interaction with `--hook`.
- The declared byte bound at 262,144, with the line and source caps unchanged, an over-cap source skipped and named, and no operator bound flag.
- The extended skip-entry rules on the credential firewall and the proposal header.
- The report members, the human diagnostic lines, and the refusal summaries.
- The mapping-stage non-mappable-flag-literal disclosure (OQ-5 resolution).
- The operator guides' dynamic-profile conversion and hook procedures, and the reconciliation of the pinned specification, guide, reference, and registry pages.
- TDR-0087 as the governing record, with its index row.

### 7.2 Out of Scope

- [OUT] Any grammar extension: line-level disclosure, variable-reference resolution, `source` following, or conditional evaluation.
- [OUT] Any execution, sourcing, shell parsing, environment read, child process, or network call.
- [OUT] Any new error identity, event code, announcement code, state record kind, schema identifier, or envelope key.
- [OUT] Any operator flag that raises or overrides a read bound, including a hook-size flag.
- [OUT] Merge or update semantics for `--write`, and any modification of an existing target document.
- [OUT] Making the reference host's profile files mappable, or changing the owner's 2026-11-20 disposition.
- [OUT] The provider engine, chain resolution, quota, parks, profiles, watching, simulation, and every other provider subcommand.
- [OUT] Editing TDR-0061, or the GH-374 evidence artifact.
- [OUT] Any change to the committed provider policy or to the operator's local configuration.

### 7.3 Deferred / Maybe-Later

- Line-level disclosure (skip the offending line, keep the file's static assignments). Deferred by decision: an assignment inside an `if` or `case` block would read as unconditional, so it is a new decision with its own evidence, never a property of per-source isolation.
- A named pattern that mechanically translates a bare reference to a variable the same file assigns a literal. Deferred to TDR-0061's revisit trigger 1, which requires a named pattern and tests and forbids an execution path.
- A provenance field naming the source file for each mapped name. Deferred: the per-source `sources[]` rows and the deterministic first-declaration rule answer the operational question, and a per-name field would duplicate it.
- A structured machine-readable `skipped` array separate from `sources[]`. Deferred: the single list with a `skipped` state is the one-row-per-source representation and cannot disagree with itself.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

N/A. The change is confined to one local CLI subcommand; no endpoint, route, or payload is added or modified, and no vendor endpoint is contacted.

### 8.2 Events / Messages

N/A. The migration emits no event, announcement, or state record today and adds none: the verdict is command data (the report) and the diagnostic stream, not an event. No event code, evidence key, state record kind, or capsule event is introduced.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | Declared read bounds | `PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144` (was `65536`); `PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000` unchanged; `PROVIDER_MIGRATE_MAX_SOURCES = 64` unchanged. Three declared constants, one value moved. The worst case a run can read is 64 × 262,144 bytes = 16 MiB, finite and declared. |
| DM-2 | Source-state vocabulary and the skip entry | The report's `sources[]` rows gain the state `skipped` beside the delivered `read` and `absent`. A `read` row is an admitted source and carries `kind`, `path`, and `bytes`; a `skipped` row carries `kind`, `path`, `reason` (one member of DM-3's closed set), `line` **only** when the grammar located the construct, and an optional `summary` carrying the reader's content-free declared-bound message when the skip is a cap skip — `is 262145 bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144`, `is 2001 lines; PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000`, or `declares more than PROVIDER_MIGRATE_MAX_SOURCES = 64`; an `absent` row is the delivered kind-level statement (`kind`, `path`, `state: absent`) for a source kind with no present source. A skip row never carries source text, a credential value, or any content beyond `path` and that declared-bound message. No separate `skipped[]` array exists, so one source cannot be represented twice. |
| DM-3 | The closed reason set | Nine reasons. `no-source`, `unreadable-source`, `oversized-source`, `shell-construct`, `dynamic-value`, `target-exists`, `proposal-invalid`, `no-checkout` keep their delivered meaning; `no-mappable-source` is added. Scope per reason is fixed by the closed refusal matrix in Appendix A: `oversized-source`, `shell-construct`, and `dynamic-value` are skip reasons only; `target-exists`, `proposal-invalid`, `no-checkout`, and `no-mappable-source` are whole-run refusal reasons only; `no-source` and `unreadable-source` are both, with the scope named in the verdict. |
| DM-4 | The migration report | `sources[]` (per selected present source plus absent-kind rows, per DM-2), `mapped[]` (`{name, target}`), `unmapped[]` (names), and `writtenPath?` — all delivered members, with `sources[]` now per source instead of one aggregate row per kind. Every selected present source appears exactly once; the union of present rows and absent-kind rows is disjoint; order is deterministic (profile sources in sorted path order, then the hook). |
| DM-5 | The proposal header | Delivered header lines (sources read, sources absent, unmapped names) plus `# sources skipped: <path> (<reason>[ at line <n>][: <summary>]); ...`, present only when a source is skipped and carrying each skip's declared-bound summary where it has one. The header never carries content from a source. |
| DM-6 | The invocation grammar | `provider migrate legacy [--profiles-dir <dir>] [--hook <path>] [--file <name>]... [--write]`. `--file` requires a value, is repeatable, and contributes one member per occurrence (repetition is not an error, unlike `--fixture`). The foreign-flag message and the value-shape message are pinned in §16.2. |
| DM-7 | The migrate exit projection | The provider command's `exitProjection` returns `user-validation` when the data is a migration result whose report carries at least one skipped source, and `success` otherwise (beside the delivered profile-resolve rule). The projection module remains the only holder of exit digits; the value 1 is reached through `user-validation`, never written in the command or the handler. |
| DM-8 | Path construction and derived-segment validity | The mapper's path segments are either table constants or data-derived segments; the data-derived segments are the per-agent model address's profile literal, its lowercased agent token, and the credential reference name derived from a credential-shaped variable name (its stem lowercased and underscores replaced with hyphens). A profile literal or agent token equal to `__proto__`, `prototype`, or `constructor` is a prototype key and is not a valid derivation target: the name is disclosed `unmapped` by name and omitted while the source stays admitted and the run keeps its typed verdict. A credential reference that derives a prototype key — `constructor` or `prototype`, since the underscore-to-hyphen derivation makes `__proto__` unreachable, for example `CONSTRUCTOR_API_KEY` — is pre-existing behaviour, unchanged by this change and accepted as a documented limitation with no new acceptance criterion: the reference is placed as an own key, so it mutates no shared object, and the emitted proposal is refused as the typed `provider.migrate.refused (proposal-invalid)` by the delivered validator, which refuses those mapping keys — never an inherited-property traversal, never an `Object.prototype` mutation, and never an unclassified internal fallback. Every constructed node is created and read as an own property (an own-property definition or a prototype-free node), so a parsed name or value never creates, reads, or traverses an inherited property and cannot write onto `Object.prototype`. The report's `mapped[]` never names a target the emitted branch does not contain. |

### 8.4 External Integrations

None added. The migration reads local files through the injected filesystem facts only: no credential port, no environment read, no network call, no child process.

### 8.5 Backward Compatibility

- **A clean run keeps the delivered mapping.** With no `--file`, a static profile directory whose names map at least once, and no hook (or a static hook), the proposal's `provider` branch, its `mapped` and `unmapped` entries, and the exit code 0 are the same as the delivered command's for the same inputs. The one deliberate extension is that the header and `sources[]` name each source individually instead of one aggregate row per source kind; the `# sources read:` header line therefore lists the files rather than the directory.
- **The delivered flags keep their meaning.** `--profiles-dir`, `--hook`, and `--write` behave as delivered; `--file` is additive, and an invocation that uses none of the new surface cannot reach new behaviour except where the delivered behaviour was the whole-run refusal this change replaces or one of the two recorded outcome changes below.
- **Two delivered outcomes change by decision, not by parity.** First, a mapping-table flag whose literal is not mappable was refused `dynamic-value` for the whole run; it is now an admitted source whose name is disclosed `unmapped` (DEC-11, AC-F1-3). Second, a run whose admitted names are all `unmapped` exited 0 with a proposal that declared nothing; it is now the total refusal `provider.migrate.refused (no-mappable-source)` at exit 1 and writes nothing (DEC-3, AC-NFR7-1). Both are accepted behaviour changes recorded in TDR-0087's Negative Outcomes and asserted by acceptance criteria; neither is presented as unchanged behaviour.
- **The refusal identity is invariant.** `provider.migrate.refused` keeps its domain, category (`user`), retryability (false), consequence (`not_landed`), projection (`user-validation` → exit 1), summary, and remediation hint. Only the reason set and the scope of when the identity fires move, and the summary "refused the whole run" remains true because the identity now fires only on whole-run refusals.
- **Every delivered reason keeps its meaning.** A reason that named a condition before names the same condition; `no-source` gains a per-source scope for a named absent file without losing its whole-run meaning.
- **The report is extended with a recorded shape change.** `mapped[]`, `unmapped[]`, and `writtenPath` keep their shapes. `sources[]` moves from one aggregate row per kind to one row per present source plus an absent-kind row; a consumer that aggregates by `kind` still obtains the delivered per-kind view, a consumer that reads a row's `path` now obtains a file path rather than a directory, and the move is recorded here because it is an extension required by the ticket's "names every mapped and every skipped source", not a removal. The only in-repo consumers are the command's own diagnostic text and the pinned tests.
- **`--json` shape.** `data.proposal` and `data.report` keep their positions; `report.sources[]` rows carry the delivered members plus `reason` and `line` on skipped rows.
- **No migration, no state.** Nothing durable is read, written, or transformed except the optional created document; there is no schema, record, key, or back-fill change, and reverting the behaviour requires no state repair.

### 8.6 Verdict and Exit Contract (one place)

| Condition | Verdict | Envelope | stdout | Writes | Exit |
|---|---|---|---|---|---|
| Selected set empty (`no-source`) | Total refusal | `provider.migrate.refused` (`no-source`) | no proposal | none | 1 |
| Profiles directory unlistable, no `--file` | Total refusal | `provider.migrate.refused` (`unreadable-source`, the directory) | no proposal | none | 1 |
| Selected set non-empty, no name mappable (including when every named `--file` target is absent) | Total refusal | `provider.migrate.refused` (`no-mappable-source`) naming every skipped source with its reason and, for a cap skip, its declared-bound summary, and — in the all-unmapped arm — each admitted source and each of its unmapped names | no proposal | none | 1 |
| ≥ 1 admitted, ≥ 1 skipped, ≥ 1 mapped | Partial | Success envelope with data; no error identity; each skip carries its reason and, for a cap skip, its declared-bound summary | proposal | only with `--write` | 1 (`user-validation`) |
| ≥ 1 admitted, 0 skipped, ≥ 1 mapped | Clean | Success envelope with data | proposal | only with `--write` | 0 |
| Aggregate proposal invalid | Total refusal | `provider.migrate.refused` (`proposal-invalid`) | no proposal | none | 1 |
| Target exists on `--write` | Total refusal | `provider.migrate.refused` (`target-exists`) | no proposal | none | 1 |
| No checkout on `--write` | Total refusal | `provider.migrate.refused` (`no-checkout`) | no proposal | none | 1 |
| `--file` value not a bare `.sh` basename | Invocation refusal | `input.value.rejected` (delivered input identity, outside the migration reason set) | no proposal | none | 1 |
| Platform failure prevents the read or write | Unclassified failure | delivered failure path | — | — | 2 |

In every refusal row, `stdout` carries **no proposal**: in human mode it carries no proposal and the single refusal summary goes to the diagnostic stream; under `--json` it carries the error envelope (the delivered machine payload) and never `data.proposal` or any other `data` member. A refusal writes nothing, and a `--write` refusal creates no target directory. An over-cap skip names the source, the reason, and the declared bound it crossed on **both** verdicts that report it: on a partial verdict in the `migrate skipped:` line, the partial summary, the proposal header, and the report row; on a total refusal in the single summary. No skip ever carries source text or a credential value.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Determinism and single reads | Identical source bytes and an identical selected set produce byte-identical stdout, diagnostic lines, and report JSON across repeated runs and across independent compositions; each selected source is read exactly once; directory order, flag order, and flag repetition are never inputs; zero byte difference on a reordered or repeated `--file` set |
| NFR-2 | Hermeticity and no shared-state mutation | Zero child processes, shells, `source` calls, `eval`/`Function` references, word-splitting, glob expansion, environment reads, and network calls on every path, proven by a structure scan and a canary side-effect file that is never created; and zero mutation of any shared or global object: every constructed path node is an own property, so no parsed name or value can create or traverse an inherited property or write onto `Object.prototype` |
| NFR-3 | Bounded reads | Three declared caps (262,144 bytes, 2,000 lines, 64 sources); a source over a cap is skipped naming the source and the bound, and zero bytes or lines of it are emitted; no truncation; no operator flag raises or overrides a bound; worst-case read ≤ 16 MiB per run |
| NFR-4 | Credential secrecy | Zero credential-shaped values in stdout, stderr, the JSON envelope, the report, the proposal header, the diagnostic lines, or a written document; a skip entry carries only its path, reason, optional line, and content-free declared-bound summary; a byte scan for planted canaries returns 0 matches |
| NFR-5 | Verdict completeness | Exactly one `sources[]` row per selected present source; zero selected present sources missing from the verdict; every skip row carries a closed reason, a line for a grammar reason, and the declared-bound summary for a cap skip; zero silent omissions; every derived count (`mapped`, `unmapped`, `skipped`, `absent`) agrees with the rows |
| NFR-6 | Exit honesty | Exit 0 requires ≥ 1 admitted, 0 skipped, and ≥ 1 mapped; a partial verdict is data-bearing at exit 1 through the delivered projection; a total refusal is exit 1 with no proposal emitted — in human mode stdout carries no proposal and the refusal summary goes to the diagnostic stream, while under `--json` stdout carries the error envelope and never `data.proposal` or any other `data` member — and with no write; zero exit digit literals added outside the projection module |
| NFR-7 | Backward compatibility | A clean run on the same inputs produces the same `provider` branch, the same `mapped` and `unmapped` entries, and exit 0; the only extensions are that `sources[]` and the header name each source instead of one aggregate row per kind and that one reason and the `skipped` state are added; two delivered outcomes change by decision and are recorded rather than folded into parity: a mapping-stage non-mappable literal becomes an `unmapped` disclosure instead of a whole-run `dynamic-value` refusal (DEC-11), and an admitted set whose names are all `unmapped` becomes the total refusal `no-mappable-source` at exit 1 instead of the delivered exit 0 (DEC-3); the refusal identity's category, retryability, consequence, projection, summary, and hint are unchanged; every delivered reason keeps its meaning |
| NFR-8 | Selection containment | Zero filesystem reads or writes outside the declared profiles directory are caused by a `--file` value; a value with a separator, with `..`, absolute, or not ending in `.sh` performs zero filesystem operations; containment is a property of the constructed path (the directory's own symlinks are followed as the operator placed them, as delivered) |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- **No new telemetry.** No metric, log channel, trace, event code, announcement code, alert, or state record is added. The change is observable through the delivered command surfaces.
- **The verdict is the evidence.** For a clean or partial verdict the report is the observability surface: one row per selected present source, each carrying its state, and each skipped row carrying its reason and, where the grammar located it, its line. For a total refusal the single refusal summary is the surface, naming every skipped source and, in the all-unmapped arm, each admitted source and each of its unmapped names, with no report and no `data` member. An operator can reconstruct the whole run from the verdict and the diagnostic lines without re-running.
- **The skipped list is the remedy list.** The skipped entries are the work list for hand-authoring a dynamic profile: each names a source and the construct class that stopped it, which is what the conversion procedure acts on.
- **Output is bounded and content-free.** The report carries paths, reasons, lines, and mapped/unmapped names — never source text and never a value. It is subject to the same discipline that already keeps the proposal free of credential values.
- **Failure is loud, never partial-silent.** A skipped source moves the run off exit 0; a run with nothing mappable refuses whole-run. There is no state in which a source is unaccounted for and the run reads as clean.
- **The reference-host outcome is recorded once, as evidence.** On the reference host the verdict after this change is 9 skipped / 0 admitted → `no-mappable-source`, nothing written. That is delivery evidence for the change record, not a runtime assertion and not an acceptance criterion.
- **Operator reproduction.** The observed whole-run refusals and their correction are reproducible from committed fixtures alone; no live host state is a test dependency.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | A skip becomes silent, so a source is omitted and the run reads as clean | H | L | One-row-per-source oracle over a mixed directory; a skip matrix placing the skipped source first, middle, and last; NFR-5 asserts zero omissions | L |
| RSK-2 | A skip entry or the header leaks source content or a credential value | H | L | The skip shape is `{path, reason, line?}` by contract; canary fixtures in skipped and admitted sources scanned across every output and the written document; the name-first firewall is unchanged | L |
| RSK-3 | Exit 1 is read as failure, so an operator discards a valid partial proposal | M | M | The envelope carries data and no error identity; the summary names what mapped; the header carries the skipped list into the document; the distinction is documented; if operators are observed discarding it, re-deciding the projection is TDR-0087's revisit trigger 4, never making a partial run exit 0 | M |
| RSK-4 | A `--file` value widens the read set or escapes the declared directory | H | L | Bare-basename rule; a separator, `..`, absolute, or non-`.sh` value is refused at invocation with zero filesystem operations; the injected fact source records every path read and the test asserts none outside the named set; the directory is not listed when `--file` is present | L |
| RSK-5 | A mapping-stage condition still ends the run, contradicting the per-source verdict | M | L | The mapping-stage non-mappable flag literal becomes an `unmapped` disclosure (OQ-5), so no mapping-stage condition can end a run; the proof asserts every run-end is one of the matrix rows | L |
| RSK-6 | Raising the byte cap multiplies the worst-case read | M | L | The bound stays declared (16 MiB worst case); the size-first check refuses from the stat entry before allocating; no per-source allocation above 256 KiB | L |
| RSK-7 | The change is diagnostic on the only measured host, so its value is low | M | H | Stated plainly; the value is a complete honest verdict, explicit selection, the correct hook reason, and an executable conversion guide; the assumption that other hosts hold whole static files is recorded as low-confidence and is TDR-0061 revisit trigger 1's live condition | M |
| RSK-8 | Current-truth docs still assert the whole-run refusal and the 65,536-byte bound | M | H | §22 names every page and pin; DOD-6 requires the reconciliation and a residual-gap sweep; the doc-conformance check pins the new phrases | M (until phase 7 lands) |
| RSK-9 | The per-source `sources[]` shape breaks a consumer that expected one aggregate row per kind | M | L | The extension is recorded, `mapped`/`unmapped`/`writtenPath` are unchanged, the only in-repo consumers are the command's own text and the pinned tests, and `--json` is documented; a consumer that reads by path still finds every source | L |
| RSK-10 | A name declared by two admitted sources is silently dropped | L | L | The rule is deterministic and stated (first in selection order wins); it is a name, not a source, so no source is omitted; the verification requires a duplicate-name case — one name declared in two admitted sources — asserting that the first in selection order wins and the later declaration is neither repeated nor an error. No delivered case covers this today, so the claim rests on that added case and not on an existing one. | L |
| RSK-11 | The raised cap admits a source that is then parsed and misread as static | H | L | The grammar is unchanged and refuses each construct it cannot classify; a program-shaped fixture is skipped `shell-construct`, never mapped | L |
| RSK-12 | An unlistable directory with `--file` is silently treated as a set of absent files | M | L | Each named file is resolved and skipped `no-source` by name; the verdict names them and the run cannot be clean; the condition is stated in F-2 and F-3 | L |

## 12. ASSUMPTIONS

- **A-1**: A legacy profile file is policy on its own, so one file's refusal says nothing about another's; per-file isolation matches the unit of meaning.
- **A-2**: A host that still runs the pre-iteration hook holds a program-shaped file, not a declarative profile; the reference host's measurement is the evidence, and the hook's remedy is declaration plus retirement.
- **A-3**: Operators read the skipped list and complete a partial `--write` by hand; the create-only slot is the reviewed artifact.
- **A-4**: A machine consumer reads the result envelope, not only the exit code, so a data-bearing exit 1 is distinguishable from a refusal.
- **A-5**: The shipped hook's line count stays under 2,000; the byte cap is what admits it. A hook that grows past 2,000 lines is skipped for size, by lines, and re-deciding that cap is TDR-0087's revisit trigger 3.
- **A-6**: Selection containment is a property of the constructed path, not of symlink targets: the declared directory's own symlinks are followed as the operator placed them, exactly as the delivered reader follows the installed hook's symlink.
- **A-7**: No credential value is needed to migrate; only a credential-shaped name's reference is representable.
- **A-8**: No other identity, event, announcement, or state record carries migration state, so the verdict is the report and the diagnostic stream only.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | TDR-0087 (authored in this change) | The scoped supersession of TDR-0061 C-3 authorises the per-source verdict; its D1–D7, C-1..C-8, verification criteria, and six questions govern this specification |
| Depends on | TDR-0061 (retained clauses) | The assignment-only grammar, the name-first firewall, mapping, bounded reads, brand-neutral defaults, and the create-only write remain in force; only C-3 and its restatements are superseded |
| Depends on | TDR-0005 (exit projection) | Exit codes are a projection and the projection module is the only holder of exit literals; the partial verdict uses the delivered carrier |
| Depends on | Delivered migration (GH-350) | The reader, parser, mapper, proposal builder, validator gate, and the refusal identity are extended, not replaced |
| Depends on | Delivered provider configuration and proposal validator (GH-223, GH-374) | The aggregate proposal is validated exactly as before |
| Depends on | Delivered offline replay `provider simulate` (GH-350) | The proof step the conversion procedure names |
| Depends on | The GH-374 evidence and the owner disposition of 2026-11-20 | Bounds the scope: no grammar extension, the hook retired rather than migrated |
| Blocks | The story's closure (M4-S17) | The ticket's four acceptance criteria and five required behaviours are met by this contract |
| Blocks | A future declarative adoption on a host with static profiles | Until the verdict is per source, one dynamic file costs the static ones |
| External | None added | No vendor endpoint, credential, or transport call is introduced |

## 14. OPEN QUESTIONS

The six questions TDR-0087 left to this specification are resolved here; none remains open. Each resolution is a contract statement carried by the named section, and each is testable.

| ID | Question | Resolution | Status |
|----|----------|------------|--------|
| OQ-1 | What is the final token for the new closed reason, and does the error-table row's remediation hint name it? | The token is `no-mappable-source`. The hint is unchanged: "Read the named reason, file, and line; hand-author the policy, or correct the source and re-run." Its first clause already instructs the operator to read the named reason, so naming the token in the hint adds nothing and the hint stays a stable, reason-agnostic sentence. The identity's category, retryability, consequence, projection, and summary are unchanged (DM-3, §8.5, Appendix A). | Resolved (DEC-3) |
| OQ-2 | Which closed reason does a named `--file` target that is absent carry? | `no-source`, read per source. The token keeps its whole-run meaning ("no source exists") and gains a per-source scope ("the named source is not there"). A named path that exists but is not one readable regular file is `unreadable-source`. The set is not widened for absence (DM-3, F-3, Appendix A). | Resolved (DEC-9) |
| OQ-3 | How is a `--file` value that is not a bare `.sh` basename classified? | As the command's invocation refusal — the delivered input identity `input.value.rejected`, at exit 1, before any filesystem read — exactly as a foreign flag is refused today. The value is never resolved against the filesystem, so it can never widen the read set. The message is pinned in §16.2 (DM-6, F-3, F-8). | Resolved (DEC-10) |
| OQ-4 | Is a source whose names are all `unmapped` admitted, and what does a run that maps no name at all do? | It is admitted: TDR-0061 D3 makes `unmapped` a disclosure, not a refusal, and the row stays `read`. But exit 0 requires at least one mapped name, so a run that maps nothing does not exit 0: a run with sources and no mapped name is a total refusal `no-mappable-source`, because the run produced no mappable policy. This uses C-4's "only when" as necessary rather than sufficient (F-2, DM-3, DEC-3). | Resolved (DEC-3) |
| OQ-5 | What happens to the mapping table's refusal of a recognised flag name whose literal is not mappable? | It follows D3: the name is disclosed `unmapped` and omitted, never refused. The literal was already admitted by the grammar, so disclosing the name loses no safety and keeps the invariant that no mapping-stage condition can end a run. The value is never emitted; only the name is (F-1, DM-3, DEC-11). | Resolved (DEC-11) |
| OQ-6 | Which reason does a skipped source carry when more than one applies? | The first check that fails in the delivered order: declared byte size, then readability, then byte length, then line count, then the grammar. The grammar's own first failing line decides the line and whether the reason is `shell-construct` or `dynamic-value`. The order is fixed so paired runs cannot differ (F-1, NFR-1, DEC-8). | Resolved (DEC-8) |

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | The unit of refusal is the source. Each selected present source is admitted or skipped exactly once, and a skip carries path, a closed reason, and an optional grammar line, never content. | TDR-0087 D1/C-1: a profile file is policy on its own, so containing the failure to the file is the smallest unit whose meaning is self-contained, and account-once with a content-free entry is the inversion of a silent or leaky skip. | 2026-12-05 |
| DEC-2 | The partial verdict is data at exit 1 through the delivered data-dependent `exitProjection` returning `user-validation`. No exit literal is added. | TDR-0087 D6 and TDR-0005: the contract already carries a negative verdict with data, and the projection module is the only holder of exit digits. A new exit literal would duplicate a delivered carrier. | 2026-12-05 |
| DEC-3 | The new reason is `no-mappable-source`, and it fires when the selected set is non-empty and no name is mappable — whether none is admitted (including when `--file` named only absent files) or every admitted source's names are all `unmapped`. Exit 0 requires at least one mapped name. | One token for one concept (nothing could be carried), no tenth reason, and no misuse of `proposal-invalid` for a proposal that is merely empty. C-4's "only when" is necessary, and TDR-0087 explicitly requires that a run mapping nothing does not exit 0. | 2026-12-05 |
| DEC-4 | `--file <name>` is repeatable, bare `.sh` basename only, sorted and deduplicated, resolved under `--profiles-dir` or the derived default; when present the directory is not listed; it never selects the hook. | TDR-0087 D2/C-5: a basename that cannot contain a separator cannot cause a read outside the declared directory, sorted and deduplicated input makes flag order and repetition non-inputs, and the hook's own flag keeps its delivered rule. | 2026-12-05 |
| DEC-5 | `PROVIDER_MIGRATE_SOURCE_MAX_BYTES` is 262,144; the 2,000-line and 64-source caps stand; an over-cap source is skipped naming the source and the bound, never truncated; the first 64 selected sources are read in selection order and each further one is skipped `oversized-source` naming the source-count bound. No bound flag exists. | TDR-0087 D3/C-6: the cap is set so the measured hook and its recent history fit with margin (about 3.5×) while the worst case stays finite (16 MiB). Making the source-count overflow a per-source skip is the only reading consistent with account-once and with C-7's list of whole-run refusals, which does not include the count cap. | 2026-12-05 |
| DEC-6 | Parsing stays static and unchanged. Nothing is executed, sourced, word-split, evaluated, or read from the environment, on the skip path as on every path. | TDR-0087 C-2, TDR-0061 C-1, and the owner disposition: an importer of shell must not be a shell, and the only safe classification of a construct is refusal. | 2026-12-05 |
| DEC-7 | `--write` stays create-only and writes on a partial verdict, with the header naming each skipped source and its reason, and exits 1; with no mappable source it refuses and writes nothing. | TDR-0087 D5: a host whose default hook is a program yields a partial verdict on every run, so write-only-on-clean would make `--write` unusable there; the header carries the partial state into the committed document. | 2026-12-05 |
| DEC-8 | When several skip reasons apply, the first check in the delivered order wins: declared byte size, readability, byte length, line count, then the grammar. | A fixed order makes the verdict deterministic and reproducible; it also preserves the delivered size-before-allocate check. | 2026-12-05 |
| DEC-9 | An absent named `--file` target is skipped `no-source`; a named path that exists but is not one readable regular file is skipped `unreadable-source`. | The token is reused rather than the set widened, as TDR-0087 recommends, and the absence/readability distinction is the delivered one. | 2026-12-05 |
| DEC-10 | A `--file` value that is not a bare `.sh` basename is refused at invocation as `input.value.rejected` with the pinned message, before any filesystem read. | The value is an invocation mistake, not a source; classifying it as a skip would imply a filesystem lookup that must never happen, and the delivered input refusal already exits 1 with an actionable message. | 2026-12-05 |
| DEC-11 | A recognised flag name whose literal is not mappable is disclosed `unmapped` by name and omitted, never refused at the mapping stage. | TDR-0061 D3 makes `unmapped` a disclosure; the literal was already admitted by the grammar, so no safety is lost, and the per-source verdict's invariant — no mapping-stage condition ends a run — holds. The value is never emitted, only the name. | 2026-12-05 |
| DEC-12 | The report keeps one `sources[]` list whose rows carry `state: read \| absent \| skipped`, with `reason` and `line` on skipped rows, instead of a second `skipped[]` array. | One list is the one-row-per-source representation and cannot disagree with itself; a separate array would duplicate rows and could drift. The delivered `sources[]` members are extended, not replaced. | 2026-12-05 |
| DEC-13 | The verdict names every mapped source by path (`state: read`) and every skipped source by path with reason and line. | AC1 and AC4 require the verdict to name mapped and skipped sources; the delivered aggregate-directory row could not, so per-source rows are the minimum representation that satisfies the ticket. | 2026-12-05 |
| DEC-14 | TDR-0087 governs. TDR-0061 C-3 and its restatements are superseded in scope; every other clause stands, and TDR-0061 is not edited. | ODR-0004 DC-5 and ODR-0007's scoped-supersession form, applied to a `negotiable: no` clause: the successor moves only the clauses that move and leaves the predecessor's file and status untouched. | 2026-12-05 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| Provider contracts (`packages/core/src/contracts/provider.ts`) | Updated — `PROVIDER_MIGRATE_SOURCE_MAX_BYTES` moves to `262144`; the three declared caps keep their names and the line and source values are unchanged |
| Migration grammar, firewall, mapper, and builder (`packages/core/src/provider/migrate.ts`) | Updated — the migrate report and source-state types gain the `skipped` state with `reason`, `line`, and the optional declared-bound `summary`; the parser returns a per-source outcome; `PROVIDER_MIGRATE_REFUSAL_REASONS` gains `no-mappable-source`; a mapping-stage non-mappable literal becomes `unmapped` and no longer refuses the run (DEC-11, AC-F1-3); the header names skipped sources with their bound summary |
| Legacy source reader (`packages/adapters/src/file/provider-migrate-source.ts`) | Updated — per-source read outcome and skip reason in place of a whole-run failure; `--file` selection with the basename rule, sorting, deduplication, and resolution under the declared directory; the size-first check is retained |
| Provider command grammar and projection (`packages/cli/src/commands/provider.ts`) | Updated — `--file` in the grammar and in `requiresValue`, repeatable; the foreign-flag message and the new value-shape message; `exitProjection` returns `user-validation` for a partial migration report; the migrate data guard and report lines gain the skipped view |
| CLI edge handler (`packages/cli/src/edge.ts`) | Updated — the migrate handler composes the per-source verdict, the three-way exit, the partial-all-unmapped refusal, and the write path; the write path never creates or modifies on a refusal |
| Help text (`packages/cli/src/help.ts`) | Updated — the family usage line and the provider page usage line gain `[--file <name>]...`; one `--file` option row is added in both places; the exact strings are in §16.2 |
| Exit projection module (`packages/cli/src/projection.ts`) | Unchanged — the only module allowed to contain exit digits; `user-validation` → 1 is delivered |
| Error table (`packages/core/src/contracts/error-table.ts`) | Unchanged — the `provider.migrate.refused` row keeps identity, category, retryability, consequence, projection, summary, and hint; verified, not edited |
| Tests that pin the byte bound, the three-flag grammar, the whole-run summary, or the eight-reason set | Re-pinned — `tests/behaviour/provider-migrate.test.ts`, `tests/checks/provider-migrate-cli.test.ts`, `tests/structure/provider-contract.test.ts`, `tests/structure/provider-policy-adoption-reference.test.ts`, `tests/checks/provider-evidence-bounds.test.ts`, `tests/checks/doc-conformance.test.ts`, `tests/structure/content-inventory.test.ts`, plus the golden migration suite and the fixtures inventory |
| Specification pages | Reconcile in phase 7 — `doc/spec/features/feature-provider-engine.md` (the CLI surface row and the whole-run refusal sentence), `doc/spec/nonfunctional.md` (the "64 sources of 65536 bytes" bound), and `doc/spec/features/feature-result-contract.md` if its identity description is read as whole-run-only |
| Operator guides | Updated — `doc/guides/zai-peak-hours-hook.md` (the migration contract, the bound, the hook procedure) and `doc/guides/provider-conditions-and-parks.md` (the whole-run sentence and the dynamic-profile conversion plus `provider simulate` proof) |
| Reference page and command registry | Updated — `doc/planning/oss-tooling/milestones/m1/commands/provider.md` (the usage line, the option table, the exit status) and `doc/planning/oss-tooling/cli-command-registry.md` (the `--file` member) |
| Decision records | TDR-0087 lands `Proposed` with its index row (already added); TDR-0061 is not edited; the GH-374 evidence artifact is not rewritten |
| Proof harness and fixtures | New — the mixed-directory matrix, the skip matrix, the selection matrix, the cap edges, the hook-shaped fixture, the canary fixtures, the exit-projection cases, and the write cases |

### 16.1 Plan-Scope Hints: Pinned Strings and Surfaces

These are contract strings and surfaces the plan must schedule. They are not implementation steps.

| Surface | Exact contract |
|---------|----------------|
| Foreign-flag message (`packages/cli/src/commands/provider.ts`) | Replaces `migrate legacy accepts only --profiles-dir, --hook and --write` with `migrate legacy accepts only --profiles-dir, --hook, --file and --write` |
| `--file` value-shape message (same grammar) | `migrate legacy --file takes a bare .sh basename; a separator, ".." or an absolute path is refused` — emitted as `input.value.rejected`, exit 1, before any filesystem read |
| Family usage line (`help.ts`, family page) | `<binary> provider migrate legacy [--profiles-dir <dir>] [--hook <path>] [--file <name>]... [--write]` |
| Provider page usage line (`help.ts`) | Same string as the family usage line |
| Option rows (both help entries) | `--file <name>` — `Select one legacy profile file by bare basename; repeatable (migrate legacy)` |
| Report diagnostic line | `migrate skipped: <path>: <reason>[ at line <n>][: <summary>]` — one per skipped source, emitted only when at least one source is skipped; the summary carries the declared bound for a cap skip |
| Proposal header line | `# sources skipped: <path> (<reason>[ at line <n>][: <summary>]); ...` — emitted only when at least one source is skipped, with each cap skip's declared-bound summary |
| Total-refusal summary | Carries `provider.migrate.refused`, the reason, the count of selected sources, every skipped source with its reason and, for a cap skip, its declared-bound summary, and — in the all-unmapped arm — each admitted source and each of its unmapped names, names only and never a value, with every unmapped name named and none truncated; e.g. `provider migrate legacy refused (no-mappable-source): 9 selected sources, none mappable; <path>: dynamic-value at line 11; ...; <hook>: shell-construct at line 133`, and the all-unmapped form `provider migrate legacy refused (no-mappable-source): 1 admitted source, none mappable; <dir>/a.sh: ADOS_ZAI_QUOTA_DISABLED unmapped` |
| Partial-verdict summary | Names the mapped count, the admitted-source count, and every skipped source with its reason, its line where present, and its declared-bound summary where the skip has one; e.g. `migrate legacy partial: 7 names mapped from 2 admitted sources; 1 skipped: <path>: oversized-source: is 262145 bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144` |
| Mapping-stage disclosure | A recognised mapping-table flag name (`ADOS_ZAI_QUOTA_DISABLED`) whose literal is not one of its accepted literals is disclosed `unmapped` by name and omitted; the source stays admitted; no mapping-stage refusal and no value emitted (DEC-11, AC-F1-3) |
| M1 reference page and registry | The usage line, the option table row, and the exit-status paragraph (0 clean, 1 partial/refusal, 2 platform failure) follow the same text |

**Test-plan/plan implication (mapping-stage disclosure).** The flag-with-a-non-mappable-literal arm is an acceptance case in its own right (AC-F1-3): it asserts an admitted source, the name in `unmapped`, the literal absent from every output, and the run's exit (0 when another name maps, `no-mappable-source` when nothing maps). It is not owned nominally by the total-refusal criterion, and the plan's grammar/mapper scope carries it.

### 16.2 The Three Verdicts at the Surface

- **Clean** — stdout: the proposal. stderr: `migrate sources:` (each present source, state, bytes), `migrate mapped:`, `migrate unmapped:` when non-empty, `migrate wrote:` with `--write`. Exit 0.
- **Partial** — stdout: the proposal. stderr: the same lines plus `migrate skipped:` per skipped source; `--json` `data.report.sources[]` carries the skipped rows. No error identity. Exit 1 through `user-validation`.
- **Total refusal** — no proposal: in human mode stdout carries no proposal and a single refusal summary goes to the diagnostic stream; under `--json` stdout carries the error envelope and never `data.proposal` or any other `data` member. The summary names the identity, the reason, every skipped source, and — in the all-unmapped arm — each admitted source and each of its unmapped names (names only, never a value, with every unmapped name named and none truncated). No write, no target directory. Exit 1.

## 17. ACCEPTANCE CRITERIA

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** a synthetic profiles directory holding one dynamic profile whose first offending construct is at a known line and three static profiles that are entirely `NAME=value` or `export NAME=value`, with the hook path absent, **when** `provider migrate legacy --profiles-dir <dir> --hook <absent-path>` runs, **then** it exits 1 with the proposal and the report present as data and no error identity, every static file is named by path with `state: read` and its recognised names appear in `mapped`, the dynamic file is named by path with `state: skipped`, reason `dynamic-value`, and its line, it contributes no mapped name and no content, the hook is reported `absent`, the diagnostic stream carries `migrate skipped:` for exactly that file, **and** repeating the run with the dynamic file moved between first, middle, and last position in sorted order — which necessarily changes its basename — yields an identical mapped set, and a skipped row, stdout, and diagnostic line that are identical after normalising that one basename to a placeholder and identical in every other byte; a changed mapped name, a missing or altered skip row, or a reordered verdict fails the criterion | F-1, F-2, DM-2, DM-4, NFR-5, NFR-6 |
| AC-F1-2 | **Given** two admitted sources and one skipped source, **when** the run completes, **then** every name mapped from the admitted sources is unchanged by the skipped source's presence, its position, and its reason, and a control run over the same directory with the skipped source removed produces the same mapped entries — proving a skip never aborts another source and never changes another source's mapping | F-1, NFR-5 |
| AC-F1-3 | **Given** a source that lies inside the grammar and declares the mapping table's only flag name with a literal that is not one of its accepted literals (`ADOS_ZAI_QUOTA_DISABLED=yes`), **when** the migration runs, **then** the source stays admitted (`state: read`), the flag name is disclosed `unmapped` by name and omitted from the proposal, no literal of it is emitted, and no refusal is raised at the mapping stage; **and** the run exits 0 when another admitted name maps, while a run in which no name maps is the total refusal `no-mappable-source`; **and** a source declaring an accepted literal (`0` or `1`) maps the flag as before; **and given** an admitted source whose per-agent model derivation would use a prototype-key segment — the profile literal `__proto__` beside an agent model name, or an agent token of `__proto__` — **then** that derived name is disclosed `unmapped` by name and omitted, no mapping target is emitted for it, the source stays admitted, and the run keeps its typed verdict and never ends in an unclassified internal fallback | F-1, DM-3, DM-8, NFR-6 |
| AC-F2-1 | **Given** a static profiles directory with no hook (or a static hook) and at least one name that maps, **when** the migration runs, **then** every source is admitted, nothing is skipped, the run exits 0, the proposal's `provider` branch and its `mapped` and `unmapped` entries are identical to the delivered command's for the same inputs while the header and `sources[]` name each source individually, and no error identity or `migrate skipped:` line appears | F-2, DM-7, NFR-6, NFR-7 |
| AC-F2-2 | **Given** at least one admitted source, at least one skipped source, and at least one name mapped, **when** the migration runs, **then** the envelope is a success carrying `data.proposal` and `data.report`, no error identity is raised, the report names every mapped and every skipped source, the summary names the mapped count and each skipped source, and the exit is exactly 1 through the delivered `user-validation` projection — with no exit digit literal added outside the projection module | F-2, DM-7, NFR-6 |
| AC-F2-3 | **Given** a non-empty selected set and no mappable name — none admitted (including when `--file` is given and every named target is absent, each skipped `no-source`), or every admitted source's names are all `unmapped` — **when** the migration runs, **then** it refuses whole-run as `provider.migrate.refused (no-mappable-source)`; the refusal names every skipped source with its reason and, where present, its line, and in the all-unmapped arm names each admitted source and each of its unmapped names (names only, never a value, with every unmapped name named and none truncated); no proposal is emitted — in human mode stdout carries no proposal and the refusal summary goes to the diagnostic stream, while under `--json` stdout carries the error envelope and never `data.proposal` or any other `data` member; nothing is written; no target directory is created; and the exit is 1 | F-2, DM-3, NFR-6 |
| AC-F3-1 | **Given** a directory holding four static profiles, **when** `--file b.sh --file d.sh` runs, **then** only `b.sh` and `d.sh` are read — the directory listing is never read, asserted on the injected fact source that records every path and listing it is asked for — the report names exactly those two profile sources plus the hook kind, the mapped set equals a control run over a directory containing only those two files, and reordered or repeated flags (`--file d.sh --file b.sh --file d.sh`) produce byte-identical output with each file read once | F-3, DM-6, NFR-1, NFR-8 |
| AC-F3-2 | **Given** the values `../x.sh`, `a/b.sh`, `/tmp/x.sh`, and `foo` (no `.sh`), **when** each is passed as `--file`, **then** each is refused at invocation as `input.value.rejected` with the pinned message, the injected fact source records zero reads and zero listings, no source is selected, and the exit is 1 — proving a non-basename value never reaches the filesystem and can never select the hook | F-3, F-8, DM-6, NFR-8 |
| AC-F3-3 | **Given** `--file present.sh --file absent.sh --file unreadable.sh` with a static hook present, **when** the migration runs, **then** `present.sh` is admitted and mapped, `absent.sh` is skipped `no-source` by name, `unreadable.sh` is skipped `unreadable-source` by name, neither skip aborts the other named files, the hook is read and admitted, and the verdict is partial at exit 1; **and when** `--hook <absent>` is given instead, **then** the hook is reported `absent` independently of `--file` | F-3, DM-2, DM-6 |
| AC-F4-1 | **Given** a fixture of the shipped hook's measured shape — 75,217 bytes, 1,672 lines, program-shaped — **when** it is read as the hook, **then** it is admitted to parsing and skipped `shell-construct` naming its path and its first offending line, with no size reason; **and given** a source of 262,145 bytes, **then** it is skipped `oversized-source` naming the source and `PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144`; **and given** a source of 2,001 lines, **then** it is skipped `oversized-source` naming the source and `PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000`; **and given** each of those over-cap sources beside a mapped source on a partial verdict, **then** each skip carries that same declared-bound summary in the `migrate skipped:` diagnostic line, the partial summary, the proposal header, the `--json` report row, and — with `--write` — the written header, not only on a total refusal; **and in every case** no byte or line of the source appears in any output and no source is truncated | F-4, DM-1, DM-2, NFR-3 |
| AC-F4-2 | **Given** the cap edges, **when** each is exercised, **then** 262,143 and 262,144 bytes are read and parsed, 2,000 lines are read and parsed, 64 selected sources are all read, and a 65th selected source is skipped `oversized-source` naming `PROVIDER_MIGRATE_MAX_SOURCES = 64` without being read; **and when** a 65th selected source is placed beside a mapped source on a partial verdict, **then** its skip carries `declares more than PROVIDER_MIGRATE_MAX_SOURCES = 64` in the `migrate skipped:` line, the partial summary, the proposal header, the `--json` report row, and — with `--write` — the written header; **and when** an unknown flag, including any bound-shaped flag, is passed, **then** the invocation grammar refuses it and no bound is raised or overridden | F-4, DM-1, DM-2, NFR-3 |
| AC-F5-1 | **Given** a skipped source whose lines contain a command substitution that would create a canary file, a `source` line pointing at a second file, and a conditional, **when** any of the three verdicts runs, **then** the canary file is never created, the sourced file is never read (recorded on the injected fact source), the run performs zero child processes, zero shell invocations, zero environment reads, zero network calls, and the structure scan finds no child-process, shell, `eval`, or `Function` reference in the reader, parser, or command module; **and when** any input supplies a prototype-key value that would otherwise create or traverse an inherited property — a `__proto__`-shaped assignment name, a `__proto__`-valued table lookup, or a prototype-key derived profile or agent segment — **then** no `Object.prototype` mutation is observable after the run (the prototype gains and changes no property), every constructed path node is an own property, and the verdict remains typed | F-5, DM-8, NFR-2 |
| AC-F6-1 | **Given** a skipped source declaring a credential-shaped name with a distinctive canary value and a construct that causes the skip, and an admitted source declaring a second credential-shaped name with a second canary value, **when** every verdict and the `--write` path run, **then** neither canary string appears in stdout, stderr, the JSON envelope, the report, the diagnostic lines, the proposal header, or the written document, the credential-shaped name is not the cause of the skip, and an admitted credential-shaped name contributes only a reference in `mapped` | F-6, NFR-4 |
| AC-F7-1 | **Given** a partial verdict and an absent target document, **when** `--write` runs, **then** the document is created, its header names each source read, each skipped source with its reason and line, the absent kinds, and the unmapped names, and the run exits 1; **and when** the target exists, **then** the run refuses `target-exists` and the file is byte-identical afterwards; **and when** no source is mappable, **then** the run refuses `no-mappable-source`, writes nothing, and creates no target directory | F-7, DM-5, NFR-6 |
| AC-F8-1 | **Given** a clean verdict and a partial verdict, each carrying data, **when** the verdict is rendered, **then** the human diagnostic stream lists `migrate sources:` with one entry per present source and its state, `migrate skipped:` with one entry per skipped source carrying its reason, its line where present, and its declared-bound summary where the skip is an over-cap source (present only when at least one source is skipped, so a clean verdict has none), and keeps `migrate mapped:`, `migrate unmapped:`, and `migrate wrote:`; the proposal header's `# sources skipped:` segment carries the same entries with that summary; and `--json` `data.report` carries the same facts; **and given** a total refusal, **when** it is rendered, **then** it emits only the single refusal summary — naming the identity, the reason, every skipped source with its reason and its declared-bound summary where it has one, and, in the all-unmapped arm, each admitted source and each of its unmapped names (names only, never a value) — no report exists, no `data` member exists, the human stream carries no `migrate sources:`/`migrate mapped:` line family, and `--json` stdout carries only the error envelope | F-8, DM-4, NFR-5, NFR-6 |
| AC-F9-1 | **Given** the operator guides delivered by this change, **when** they are read, **then** they state the dynamic-profile conversion procedure naming the four intent classes to carry into `provider.profiles` — seats, chains, peak windows, and budgets — with the proof step `provider simulate --fixture <path>` and its zero-write, zero-credential, zero-network properties; the executable hook procedure (read the reason, declare the intent, prove with `provider simulate`, retire the hook); the rule that an over-cap source is refused and never truncated; and the new bound values; **and** a doc-conformance check pins those required phrases and fails if any is absent | F-9, NFR-7 |
| AC-NFR1-1 | **Given** identical source bytes and an identical selected set, **when** the run is repeated three times and across two independent compositions, and with reordered or repeated `--file` flags, **then** stdout, the diagnostic lines, and the report JSON are byte-identical, each source is read exactly once, and neither directory order nor flag order nor repetition is an input | NFR-1, F-3 |
| AC-NFR7-1 | **Given** an invocation that uses none of the new surface, a static directory with no hook, and at least one name that maps, **when** the migration runs, **then** the proposal's `provider` branch, its `mapped` and `unmapped` entries, and the exit code are identical to the delivered command's for the same inputs, the header and `sources[]` name each source individually, and no error identity appears; **and when** the delivered all-unmapped run — a static directory whose names the table does not map, which the delivered command exited 0 — is replayed, **then** it is the total refusal `provider.migrate.refused (no-mappable-source)` at exit 1, the accepted behaviour change recorded in §8.5, NFR-7, and TDR-0087's Negative Outcomes; **and when** the refusal identity row and the reason set are compared with the delivered ones, **then** the row is unchanged and the set is exactly the delivered eight plus `no-mappable-source`, with every delivered reason keeping its meaning | NFR-7, DM-3 |

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- **One change, no flag.** The per-source verdict, the selection, and the bound are one contract; a feature flag would leave the all-or-nothing path reachable and would need its own removal. Nothing in configuration enables or disables the behaviour.
- **Capability exposure order.** The verdict's carriers ship together — the constant, the report members, the selection, the projection, the messages, the header — and the tests that pin them are re-pinned in the same change. The plan owns phase structure; no plan detail belongs in this specification.
- **No operator action is required.** No configuration edit, migration step, credential rotation, or file move is required to keep an existing clean invocation working. An operator who wants selection opts in with `--file`.
- **Proof before merge.** The mixed-directory matrix, the skip matrix, the selection matrix, the cap edges, the hook-shaped fixture, the canary suites, the exit-projection cases, and the write cases must be green in the aggregate gate before review.
- **Branch and target.** Delivered on its own branch with the pull request targeting the tooling integration branch and left open for merge authority; commits follow the repository's convention and route through the commit primitive.
- **Documentation lands in this change and is reconciled in phase 7.** The operator guides are updated here because they are the conversion procedure the ticket requires; the specification pages, the reference page, and the registry are reconciled in phase 7, and the pinned phrases are re-pinned with them.
- **Decision record lands with the change.** TDR-0087 stays `Proposed` until the human owner accepts it at the pull-request review; its index row lands with it.
- **No announcement or operator communication** is required beyond the guides: the observable change is that `provider migrate legacy` stops discarding the static files beside a dynamic one and stops blaming size for a program.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

N/A in the schema sense: no state record, schema, key, or durable document shape changes, and nothing durable is read or transformed except the optional created document. Two operational notes: a partial `--write` creates a document that must be completed by hand, and because `--write` is create-only, re-running refuses `target-exists` rather than updating it; and the change does not attempt to migrate any host's legacy files automatically — a host whose sources are all dynamic receives the total refusal and follows the conversion procedure.

## 20. PRIVACY / COMPLIANCE REVIEW

N/A for personal data: no personal data is collected, derived, or exposed. The migration reads local legacy files that belong to the operator and emits only paths, reasons, lines, mapped policy names, and a proposal. The change adds no new data class, no retention, and no transfer: the new surface (the skip entry) is content-free by contract, and no credential value is representable on any path.

## 21. SECURITY REVIEW HIGHLIGHTS

- **No execution, on the skip path as everywhere else.** The primary risk of an importer of shell is becoming a shell. The grammar is unchanged, the skip path is classified by the same static grammar, and the proof includes a canary fixture whose skipped source cannot run code.
- **The credential firewall covers the new surface.** A new output list is a new place a value must never appear. The name-first rule is unchanged, the value is discarded before it is examined, a skip entry carries only a path, a reason, an optional line, and the content-free declared-bound summary, and canary scans cover stdout, stderr, the envelope, the diagnostic lines, the header, and the written document.
- **Selection is contained.** `--file` is a name, not a path: a value with a separator, with `..`, absolute, or not ending in `.sh` is refused before any filesystem operation, so the read set can never be widened and no read outside the declared directory can be caused.
- **Bounded reads.** Every read is bounded by declared caps; an over-cap source is refused from its declared size where one is available, is never truncated, and is never emitted. The worst case is finite and declared.
- **Fail-closed.** An unreadable source, an unreadable directory, a malformed proposal, an existing target, and a missing checkout all refuse; none produces a partial artifact or a write.
- **No privilege escalation.** The migration cannot write provider state, clear a park, or fabricate policy: it emits a reviewed proposal and, only with `--write`, creates one absent document.
- **No prototype pollution.** A path segment equal to `__proto__`, `prototype`, or `constructor` is not a valid derivation target: a derived profile or agent segment carrying one is disclosed `unmapped` by name, the source stays admitted, and the run keeps its typed verdict. Every constructed path node is an own property, so no parsed name or value can create or traverse an inherited property or write onto `Object.prototype`; the observable contract is asserted in AC-F1-3 (the name is disclosed and the verdict stays typed) and AC-F5-1 (no prototype mutation is observable).
- **Residual risk is low.** The change strictly increases what the operator can see and never increases what the tool may execute; every new behaviour is reversible by deleting the selection flag and one report member.

## 22. MAINTENANCE & OPERATIONS IMPACT

- **Phase-7 reconciliation is mandatory.** `doc/spec/features/feature-provider-engine.md` states the three-flag surface and the whole-run refusal sentence; it must state `--file` and the per-source verdict. `doc/spec/features/feature-result-contract.md` describes the migration identity and the result envelope; it must be reconciled wherever its one-line description reads as whole-run-only, and it must not contradict the partial verdict's data-bearing exit 1. `doc/spec/nonfunctional.md` pins "bounded at 64 sources of 65536 bytes and 2000 lines each"; it becomes 262144 bytes. `doc/guides/zai-peak-hours-hook.md` and `doc/guides/provider-conditions-and-parks.md` carry the migration contract and the whole-run sentence; both must state the per-source verdict, the bound, and the conversion procedure. The M1 reference page and the command registry pin the usage line, the option table, and the exit status. The GH-374 evidence artifact is historical and is not rewritten. The sweep set for this phase is exactly: the provider-engine page, the result-contract page, the nonfunctional bound, both operator guides, the M1 reference page, and the command registry.
- **Intermediate red pins are expected, not a defect.** The delivery phases move the byte constant, the grammar, and the reason set before the pinned tests that read `65536`, the eight-reason set, and the three-flag message are re-pinned. Until the re-pin phase (phase 3) lands, those specific tests are red by construction and the branch is not expected to be green on them; that declared intermediate state is distinguished from a regression, and any red arm outside the declared re-pin set is a defect. The page-pinned red arms are declared by the plan's phases 2, 4, and 5.
- **The closed reason inventory is a maintained invariant.** Nine reasons in the contract, in the error table's description, in the guides, in the fixtures inventory, and in the tests that pin the set. Adding a tenth reason is a contract change, not a table row.
- **The caps are declared once and tested at their edges.** A future move of the byte or line bound re-pins the same surfaces; a hook that outgrows the line cap is re-decided with evidence and never by an operator flag (TDR-0087 revisit trigger 3).
- **The skip shape is a security invariant.** A skip reported without a reason or location, reported with content, or missing from the verdict is a defect against TDR-0087 C-1 and C-3, not a migration nicety. A credential value observed in any proposal, report, skip entry, diagnostic, or log is a security defect.
- **The per-source rows are the representation.** A future separate `skipped[]` array, a per-name provenance field, or a state value on a name would duplicate the one-row-per-source representation; adding one is a contract change with its own justification.
- **Exit 1 has two meanings.** A data-bearing partial verdict and a total refusal both exit 1. The envelope distinguishes them by the presence of data or of an error, and the distinction is documented. If operators are observed reading exit 1 as failure and discarding a partial proposal, re-deciding the projection is a new decision (TDR-0087 revisit trigger 4), never making a partial run exit 0.
- **The reference-host outcome is recorded once.** On the measured host the verdict is 9 skipped / 0 admitted → `no-mappable-source`; that is evidence for the change record, and the conversion guide is the operator's path. The assumption that other hosts hold whole static files is low-confidence and is exactly TDR-0061 revisit trigger 1's live condition.
- **Cost and latency.** The raised cap changes no steady-state cost: the same single read per source, the same single proposal validation, no network, no child process, and an at-most-16-MiB worst case that only a pathological legacy directory reaches.

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Source | One legacy profile file or the pre-iteration hook, selected by discovery or by name. |
| Selected source | A source the tool discovered (a `.sh` file of the profiles directory, or the hook at its derived default path) or the operator named (`--profiles-dir`, `--hook`, `--file`). |
| Admitted source | A selected present source read once within the caps that lies entirely inside the assignment-only grammar; its recognised names are mapped and its unrecognised names are disclosed `unmapped`. |
| Skipped source | A selected present source that is absent-by-name, unreadable, over a declared cap, or outside the grammar; recorded with its path, one closed reason, and — for a grammar reason — the line. Never content. |
| Skip entry | The report row for a skipped source: `kind`, `path`, `state: skipped`, `reason`, and optional `line`. |
| Partial verdict | A run with at least one admitted and at least one skipped source: the proposal and report are data, no error identity is raised, and the run exits 1 through `user-validation`. |
| Total refusal | A run with sources and nothing mappable, or a proposal-level failure: `provider.migrate.refused` with one closed reason, no proposal, and no write. |
| Clean run | At least one admitted source, no skipped source, and at least one mapped name: exit 0. |
| `no-mappable-source` | The new closed reason for a run that selected sources but produced no mappable name — none admitted, or every admitted source's names all `unmapped`. |
| Declared cap | One of the three read bounds: 262,144 bytes, 2,000 lines, 64 sources. A cap bounds the read; it is not an operator setting. |
| Selection order | Profile sources in sorted path order, then the hook; the deterministic order in which sources are read, names deduplicated, and the source-count cap applied. |
| Conversion procedure | The documented steps that carry a dynamic profile's intent into `provider.profiles` and prove it with `provider simulate`. |
| Assignment-only grammar | Blank lines, `#` comments, and `NAME=value` or `export NAME=value` with a single-quoted, double-quoted, or bare token value; everything else is a construct and is refused, never executed. |
| Derived path segment | A mapping path segment taken from source data rather than from the table: the per-agent model address's profile literal, its lowercased agent token, and the credential reference name derived from a credential-shaped variable name. Every other segment is a table constant. |
| Prototype key | A path segment equal to `__proto__`, `prototype`, or `constructor`. As a profile-literal or agent-token segment it is not a valid derivation target: the name is disclosed `unmapped` by name and the source stays admitted. A credential reference that derives `constructor` or `prototype` is instead placed as an own key and the proposal is refused `proposal-invalid` (DM-8). |
| Reconciled pin | A test or document sentence that fixes a contract value or phrase and must be updated with it. |

## 24. APPENDICES

### Appendix A — Closed refusal and verdict matrix

| Reason | Scope | Condition | `line` | Exit |
|--------|-------|-----------|--------|------|
| `no-source` | Skip | A named `--file` target is absent (including an unresolvable directory) | no | 1 |
| `no-source` | Whole run | The selected set is empty: no `--file`, no `.sh` file in the directory or no directory, and no hook | no | 1 |
| `unreadable-source` | Skip | A named source exists but is not one readable regular file | no | 1 |
| `unreadable-source` | Whole run | The profiles directory exists but cannot be listed, and no `--file` is given (selection failed) | no | 1 |
| `oversized-source` | Skip | Declared size > 262144; byte length > 262144; lines > 2000; or the selected index > 64 | no | 1 |
| `shell-construct` | Skip | A statement or value outside the grammar that is not a dynamic-value case (a `source` line, a conditional, a separator, an unbalanced quote) | yes | 1 |
| `dynamic-value` | Skip | A value or statement that would require expansion or substitution (`$`, backtick) | yes | 1 |
| `target-exists` | Whole run | `--write` and the target document already exists | no | 1 |
| `proposal-invalid` | Whole run | The aggregate proposal fails the delivered validator or schema | no | 1 |
| `no-checkout` | Whole run | `--write` and no git checkout resolves from the invoking directory | no | 1 |
| `no-mappable-source` | Whole run | The selected set is non-empty and no name is mappable: none admitted (including when every named `--file` target is absent, each skipped `no-source`), or every admitted source's names all `unmapped` | no | 1 |
| `input.value.rejected` (outside the set) | Invocation | A `--file` value is not a bare `.sh` basename, or a foreign flag is supplied | no | 1 |

The identity for every migration row is `provider.migrate.refused` (`user`, non-retryable, `not_landed`, `user-validation`). The invocation row is the delivered `input.value.rejected`. The partial verdict is not a refusal: it is a success envelope with data and exit 1 through `user-validation`. A platform failure that prevents the read or write is the delivered unclassified path at exit 2.

### Appendix B — Ticket traceability

| Ticket item (verbatim intent) | This specification |
|---|---|
| Required behaviour 1 — per-file isolation; a dynamic or unreadable file is reported by name and does not abort the others; the verdict names every mapped and every skipped source | F-1, F-2, F-8, DM-2, DM-4, AC-F1-1, AC-F1-2, AC-F8-1, NFR-5 |
| Required behaviour 2 — selection by file or profile | F-3, DM-6, AC-F3-1, AC-F3-2, AC-F3-3, NFR-8 |
| Required behaviour 3 — the hook is either admitted at a size that fits or refused with an explicit operator procedure; the refusal names the source and the bound and never truncates | F-4, F-9, DM-1, AC-F4-1, AC-F4-2, AC-F9-1, NFR-3 |
| Required behaviour 4 — no shell evaluation; sourcing, command substitution, and conditionals refused per file, never executed | F-5, DM-3, AC-F5-1, NFR-2, Appendix A |
| Required behaviour 5 — the operator guide states what to do when a profile is dynamic (seats, chains, peak windows, budgets) and how to prove it with `provider simulate` | F-9, AC-F9-1, §16 |
| AC1 — a directory with one dynamic and several static profiles maps every static profile, names the dynamic one as skipped, exit code declaring the partial result | F-1, F-2, AC-F1-1, AC-F2-2, NFR-6, DOD-1 |
| AC2 — the 75 KB hook is either migrated or refused with a documented, executable operator procedure | F-4, F-9, AC-F4-1, AC-F9-1, DOD-4, DOD-6 |
| AC3 — no source file is executed; a shell-injection fixture cannot run code | F-5, AC-F5-1, NFR-2, DOD-3 |
| AC4 — the migration verdict lists mapped and skipped sources with reasons | F-1, F-8, AC-F1-1, AC-F8-1, NFR-5, DOD-5 |
| Change-level contract (DEC-11) — a recognised mapping-table flag name whose literal is not one of its accepted literals is disclosed `unmapped` by name, never refused at the mapping stage | F-1, AC-F1-3, DM-3, DEC-11 |
| Ticket note — the refused sources are `oversized-source` and `dynamic-value` on the reference host | §2.1, Flow 4, Appendix E; recorded as evidence, not as an acceptance criterion |

### Appendix C — Verdict examples (illustrative, content-free)

Clean:

```
stdout:
# provider migrate legacy — proposal; review and complete before committing
# sources read: /home/x/.ados/config/profiles/a.sh, /home/x/.ados/config/profiles/b.sh
# sources absent: /home/x/.ados/hooks/pre-opencode-iteration
# unmapped names: ADOS_HOOK_AGENT
$schema: "delivery.config.v1"
provider: { ... }
stderr:
migrate sources: profiles /home/x/.ados/config/profiles/a.sh: read 812 bytes; profiles /home/x/.ados/config/profiles/b.sh: read 640 bytes; hook /home/x/.ados/hooks/pre-opencode-iteration: absent
migrate mapped: ADOS_ZAI_PEAK_START_UTC -> provider.entries.zai.peak.startSecondsOfDay; ...
exit 0
```

Partial:

```
stderr:
migrate sources: profiles /home/x/legacy/profiles/a.sh: skipped; profiles /home/x/legacy/profiles/b.sh: read 640 bytes; ...
migrate skipped: /home/x/legacy/profiles/a.sh: dynamic-value at line 11
migrate mapped: ADOS_ZAI_PEAK_START_UTC -> provider.entries.zai.peak.startSecondsOfDay; ...
exit 1 (user-validation), data present
```

Total refusal:

```
envelope: provider.migrate.refused
human: stdout carries no proposal; the summary is on the diagnostic stream (stderr)
--json: stdout carries the error envelope and no `data`
summary: provider migrate legacy refused (no-mappable-source): 9 selected sources, none mappable; /home/x/.ados/config/profiles/a.sh: dynamic-value at line 11; ...; /home/x/.ados/hooks/pre-opencode-iteration: shell-construct at line 133
exit 1
```

### Appendix D — Proof matrix

| Case | Facts | Expected |
|---|---|---|
| Mixed directory | One dynamic profile, three static profiles, hook absent | All static mapped, dynamic skipped with reason and line, exit 1, data present |
| Dynamic position | The dynamic file first, middle, last (renamed each time) | Identical mapped set; skip row, stdout, and diagnostic line identical after normalising the varied basename to a placeholder and identical in every other byte |
| Clean | Static directory, no hook, ≥ 1 mapped name | Exit 0; same `provider` branch and mapped/unmapped entries as delivered; each source named |
| Total refusal | Selected set non-empty, nothing mappable (including every named `--file` target absent) | `no-mappable-source` naming every skip; every unmapped name named in the all-unmapped arm; no proposal (human none, `--json` error envelope only); no write |
| All-unmapped | Admitted source whose names are all unmapped | Total refusal `no-mappable-source` |
| Selection | Four static files, two named, reordered, repeated | Only the named read; listing never read; identical bytes |
| Non-basename | `../x.sh`, `a/b.sh`, `/tmp/x.sh`, `foo` | `input.value.rejected`; zero filesystem operations |
| Absent/unreadable named | `present`, `absent`, `unreadable`, static hook | Partial; `no-source` and `unreadable-source` by name; hook admitted |
| Hook shape | 75,217 bytes, 1,672 lines, program | Skipped `shell-construct`, not size |
| Cap edges | 262,143 / 262,144 / 262,145 bytes; 2,000 / 2,001 lines; 64 / 65 sources | Admitted / admitted / skipped naming the bound; 65th skipped and not read |
| Canary execution | Skipped source with a command substitution | Canary file never created; sourced file never read |
| Canary credentials | Canary values in skipped and admitted sources | Zero matches in every output and in the written document |
| Write partial | Partial verdict, absent target | Created with the skipped header; exit 1; re-run `target-exists` |
| Write none mappable | Total refusal, `--write` | Refused; nothing written; no directory created |
| Determinism | Three runs, two compositions, reordered flags | Byte-identical everything; one read per source |

### Appendix E — Pins this change moves

- **The byte bound.** `doc/guides/zai-peak-hours-hook.md` (the required bound phrase); `doc/spec/nonfunctional.md` ("bounded at 64 sources of 65536 bytes and 2000 lines each"); `tests/structure/provider-contract.test.ts`; `tests/structure/provider-policy-adoption-reference.test.ts`; `tests/behaviour/provider-migrate.test.ts`; `tests/fixtures/provider/contract-inventory.json`; `tests/checks/provider-evidence-bounds.test.ts`.
- **The three-flag grammar.** `packages/cli/src/commands/provider.ts` (the foreign-flag message); `packages/cli/src/help.ts` (the family usage line and the provider page); `doc/spec/features/feature-provider-engine.md` (the CLI surface row); `doc/planning/oss-tooling/milestones/m1/commands/provider.md` (usage line, option table, exit status); `doc/planning/oss-tooling/cli-command-registry.md`; `tests/structure/provider-policy-adoption-reference.test.ts`.
- **The whole-run sentence and the exit status.** `doc/guides/provider-conditions-and-parks.md`; the exit-status paragraph of the M1 reference page; `doc/spec/features/feature-provider-engine.md`.
- **The closed reason set and its size.** `packages/core/src/provider/migrate.ts`; `tests/behaviour/provider-migrate.test.ts`; `tests/structure/provider-policy-adoption-reference.test.ts`; the guides and the M1 page that enumerate the reasons.
- **The content inventory and doc conformance.** `tests/structure/content-inventory.test.ts` (the exported-member list of the reader and the parser); `tests/checks/doc-conformance.test.ts` (the pinned guide phrases).
- **The GH-374 evidence artifact is historical record and is not rewritten.** TDR-0087 and its index row are already in place.

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-05 | @spec-writer | Initial specification for GH-375 (M4-S17): per-source isolation and the accounted-once, content-free verdict; the three-way verdict with the delivered data-dependent exit projection and `no-mappable-source`; `--file` selection by bare basename; the 262,144-byte bound with the line and source caps unchanged and no bound flag; static parsing on every path; the credential firewall extended to skip entries; `--write` on a partial verdict; the report and diagnostic contract; the documented conversion and hook procedures; the six TDR-0087 questions resolved as OQs; the closed refusal matrix, the ticket traceability, and the Definition of Done |
| 1.1 | 2026-12-05 | @spec-writer | Revision after the Definition of Ready gate, iteration 1 (specification findings 4, 5, 6, 7, 10, 12). Added AC-F1-3 for the mapping-stage disclosure DEC-11 removes the delivered refusal for, with its exit class (0 when another name maps, `no-mappable-source` when nothing maps), and named the rule in F-1, §16, §16.1, and Appendix B, so the AC count is 18. AC-F1-1 now states the basename normalisation instead of demanding a literally identical skipped row and stdout across a rename. Every refusal's output contract is restated precisely — no proposal; human stdout carries no proposal and the summary goes to the diagnostic stream; `--json` stdout carries the error envelope and never `data` — in AC-F2-3, NFR-6, §8.6, §16.2, Flow 4, and Appendices C and D. The all-unmapped total refusal now names each admitted source and each of its unmapped names (names only, never a value, no truncation), in F-2, AC-F2-3, §8.6, §16.1, and Appendix D, so `feature-provider-engine.md`'s by-name disclosure stays true. The result-contract page joins the §22 phase-7 sweep and DOD-6. §22 records the expected intermediate red pins until the phase-3 re-pins, and RSK-10 claims only the duplicate-name case the verification requires rather than an existing proof. |
| 1.2 | 2026-12-05 | @spec-writer | Revision after the Definition of Ready gate, iteration 2 (blocking finding 14; same pass: findings 16, 17, 18, 23). AC-F8-1 splits its Given: a clean or partial verdict requires the `migrate sources:`/`migrate skipped:`/`migrate mapped:` line families and `--json` `data.report`, while a total refusal requires only the single summary (identity, reason, every skipped source, and in the all-unmapped arm every admitted source and every unmapped name), with no report and no `data` member. AC-F2-2's Given now includes "at least one name mapped", and AC-F2-1's mapped-name clause moves into its Given, so the all-unmapped run is unambiguously AC-F2-3's. The delivered exit-0 → `no-mappable-source` reversal is recorded as an accepted behaviour change in §8.5, NFR-7, AC-NFR7-1 and DEC-3, beside the mapping-stage disclosure, rather than claimed as parity. F-2, §8.6, AC-F2-3, DEC-3, Appendix A and Flow 4 state the every-named-`--file`-absent classification: the selected set is non-empty, each named file is skipped `no-source`, and the verdict is `no-mappable-source`, not the run-level `no-source`. Appendix D's dynamic-position row uses the AC-F1-1 basename-normalisation wording, and §10 and DOD-5 state the refusal's evidence surface without a report. |
| 1.3 | 2026-12-05 | @spec-writer | Post-delivery review remediation after code-review iteration 1, finding F-4 (PM decision: FIXED). DM-2 adds the optional, content-free declared-bound `summary` to a skipped `sources[]` row (`is <n> bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144`, `is <n> lines; PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000`, `declares more than PROVIDER_MIGRATE_MAX_SOURCES = 64`). DM-5, §16.1, F-2, F-4, §8.6, NFR-5, AC-F4-1, AC-F4-2 and AC-F8-1 carry it into the `migrate skipped:` diagnostic line, the partial summary, the total-refusal summary, the proposal and written header, and the `--json` report row, so an over-cap skip on a partial verdict names the cap it crossed rather than only the reason token. F-6, NFR-4 and §21 restate the skip entry's content-free shape with the summary. No identity, reason, cap value, AC count, or unrelated contract changes. |
| 1.4 | 2026-12-05 | @spec-writer | Post-review remediation after code-review iteration 2, finding F-19 (PM decision: FIXED). F-1 states that a data-derived path segment (the per-agent model profile literal or agent token) that is a prototype key — `__proto__`, `prototype`, or `constructor` — is not a valid derivation target: the name is disclosed `unmapped`, the source stays admitted, and the run keeps its typed verdict rather than ending in an unclassified internal fallback; and that path construction is own-property-safe, so no parsed name or value can create or traverse an inherited property or write onto `Object.prototype`. New DM-8 records the derived-segment validity and own-property construction invariant; NFR-2 and the §21 security highlights carry it; AC-F1-3 gains the derived-prototype-key arm and AC-F5-1 the no-observable-prototype-mutation arm; the glossary defines a derived path segment and a prototype key. No identity, reason, cap value, AC ID or count, or unrelated contract changes. |
| 1.5 | 2026-12-05 | @spec-writer | Post-review clarification after code-review iteration 3, finding F-34 (PM decision: record, do not change behaviour). F-1, DM-8 and the glossary now name the credential reference name — derived from a credential-shaped variable name — as the third data-derived path segment, alongside the profile literal and the agent token. A credential reference that derives a prototype key (`constructor` or `prototype`; the underscore-to-hyphen derivation makes `__proto__` unreachable, for example `CONSTRUCTOR_API_KEY`) is recorded as pre-existing behaviour, unchanged by this change and accepted as a documented limitation with no new acceptance criterion: it is placed as an own key, mutates no shared object, and the emitted proposal is refused as the typed `proposal-invalid` by the delivered validator — never an inherited-property traversal and never an unclassified internal fallback. The profile-literal and agent-token rule (declined and disclosed `unmapped`) is unchanged, as are AC-F1-3's arm and AC-F5-1's no-mutation arm. No identity, reason, cap value, AC ID or count changes. |

---

## 26. DEFINITION OF DONE

The change is done only when every item below is observed rather than asserted. Every acceptance criterion in §17 is closed by a named case, and the verdict, the bound, and the selection additionally satisfy the rules stated once in F-1, F-2, F-3, DM-1, and DM-4.

| ID | Definition-of-Done item | How observed |
|----|-------------------------|--------------|
| DOD-1 | Every functional and NFR acceptance criterion is green. | The test plan's traceability matrix maps each criterion in §17 (`AC-F1-*`, `AC-F2-*`, `AC-F3-*`, `AC-F4-*`, `AC-F5-1`, `AC-F6-1`, `AC-F7-1`, `AC-F8-1`, `AC-F9-1`, `AC-NFR1-1`, `AC-NFR7-1`) to its owning case; the aggregate gate (`pnpm check` with the workspace temp directory) exits 0, and the captured log shows every owning case green with no check skipped, disabled, or made vacuous. |
| DOD-2 | The verdict accounts for every selected source. | The mixed-directory and skip-matrix suites show exactly one `sources[]` row per selected present source plus absent-kind rows, zero omitted source, and a skip in first, middle, and last position changing nothing else (AC-F1-1, AC-F1-2, NFR-5). |
| DOD-3 | No execution is observed, not claimed. | The hermetic audit and the structure scan show zero child processes, shells, `source` calls, `eval`/`Function` references, environment reads, word splitting, and network calls, and the canary side-effect file is never created (AC-F5-1, NFR-2). |
| DOD-4 | The hook is refused for what it is, with an executable procedure. | A fixture of the shipped hook's measured shape is skipped `shell-construct` and not `oversized-source`; the guides contain the hook procedure with executable commands and the `provider simulate` proof step, pinned by the doc-conformance check (AC-F4-1, AC-F9-1). |
| DOD-5 | The verdict names mapped and skipped sources with reasons in the surface each verdict has. | For a clean or partial verdict the report, the `--json` data, and the diagnostic stream name the mapped and skipped sources with reasons and lines, and a partial verdict with `--write` carries the skipped list into the document; for a total refusal the single summary names the identity, the reason, every skipped source, and — in the all-unmapped arm — every admitted source and each of its unmapped names, with no report and no `data` member (AC-F8-1, AC-F7-1, AC-F2-3, DM-4, DM-5). |
| DOD-6 | Current-truth documentation carries no residual gap. | `@doc-syncer` reconciles every page named in §22 — the provider-engine page, the result-contract page, the nonfunctional bound, both operator guides, the M1 reference page, and the command registry — and a residual-gap sweep over that exact set finds zero statement presenting, as current, the whole-run refusal, the three-flag grammar, or the 65,536-byte bound, and no one-line identity description that reads as whole-run-only (RSK-8, §22). |
| DOD-7 | The vocabulary and the exit carrier are intact. | A set-equality inventory shows nine reasons (eight delivered plus `no-mappable-source`), zero new error identities, event codes, announcement codes, state record kinds, schema identifiers, and envelope keys, and zero exit digit literals added outside the projection module (DM-3, DM-7, NFR-6). |
| DOD-8 | The reference-host evidence is recorded once, as evidence. | The change record states the measured verdict on the reference host (9 skipped / 0 admitted → `no-mappable-source`, nothing written) and no acceptance criterion depends on it (NG-7, §10). |
| DOD-9 | Delivery hygiene and platform state are as declared. | Every commit was created through the commit primitive; the pull request is open against the tooling integration branch and unmerged, with merge authority outside the change; TDR-0087 is present, `Proposed`, and indexed; TDR-0061 and the GH-374 evidence artifact are unedited (DEC-14, §18). |
| DOD-10 | The delivery ledger and the gates support the claim. | Every declared plan phase is complete with a per-phase pm-notes `notes:` entry naming the plan phase id, the commit hash, and the test result; review reports PASS; the quality gates are green; the branch-range commit-message gate reports `PASS` over the change branch's own commits and that verdict is recorded as a pm-notes `notes:` entry. |

---

## AUTHORING GUIDELINES

This specification was authored from the ticket body as quoted verbatim by `@pm` at clarify_scope on 2026-12-05, the change's pm-notes, TDR-0087 (the record authored in this change), the delivered contracts and behaviour of the migration reader, parser, mapper, builder, command grammar, help text, error table, and exit projection, and the pinned documentation and test surfaces named in Appendix E. The PM's design decisions — per-source isolation, the three-way verdict through the delivered exit projection, `--file` with bare basenames, the 262,144-byte bound with no operator knob, static parsing, create-only `--write` on a partial verdict, and the unchanged credential firewall — are formalised here and not re-litigated; the reference host's all-dynamic profile set is recorded as evidence, not as an acceptance criterion. The six questions TDR-0087 left to this specification are resolved as OQ-1..OQ-6 and carried by the named decisions. The specification deliberately states the two places where it had to pin a contract the decision record only sketched: the report keeps one `sources[]` list with a `skipped` state rather than a second array (DEC-12), and `no-mappable-source` also covers an admitted-but-unmapped run so that a run mapping nothing cannot exit 0 (DEC-3). The known documentation contradictions are recorded as phase-7 obligations rather than silently edited or ignored.

## VALIDATION CHECKLIST

- [x] `change.ref` matches the provided `workItemRef` (`GH-375`)
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] `change.milestone` is the tracker milestone title verbatim and matches the pm-notes value (`M4: Jaiship-native delivery`)
- [x] All sections present in the required order (1–25, the Definition of Done as §26, plus the authoring guidelines and this checklist)
- [x] ID prefixes consistent and unique (`F-`, `AC-`, `NFR-`, `RSK-`, `DEC-`, `DM-`, `OQ-`, `A-`, `DOD-`)
- [x] Acceptance criteria reference at least one capability or NFR and use Given/When/Then
- [x] NFRs carry measurable values or exact predicates
- [x] Risks include impact, probability, mitigation, and residual risk
- [x] The six TDR-0087 open questions are resolved explicitly as OQ-1..OQ-6 with the resolving decision named
- [x] The per-source verdict, the skip entry shape, the skip-reason precedence, and the accounted-once rule are stated once and referenced (F-1, DM-2, DEC-8)
- [x] The three-way verdict and the exit classes are stated with the delivered projection and no new exit literal (F-2, DM-7, §8.6, AC-F2-2)
- [x] `--file` is stated as a repeatable bare-`.sh` basename, sorted and deduplicated, resolving under the declared directory, never listing the directory when present, and never selecting the hook (F-3, DM-6)
- [x] The 262,144-byte bound, the unchanged 2,000-line and 64-source caps, the no-truncation rule, and the no-bound-flag rule are stated (F-4, DM-1)
- [x] The oversized-hook operator procedure is stated with executable steps and the `provider simulate` proof (F-9, AC-F9-1)
- [x] No execution, on the skip path as everywhere else, is stated with the canary proof (F-5, NFR-2, AC-F5-1)
- [x] The credential firewall is stated as unchanged and as covering skip entries and the header (F-6, NFR-4, AC-F6-1)
- [x] The total refusal's identity, reason set, and exit class are stated, and the closed refusal matrix is complete (DM-3, Appendix A)
- [x] The report shape (`sources`/`mapped`/`unmapped`, with the skipped state and the `writtenPath`) is stated, with the union/disjointness and one-row-per-source invariants (DM-2, DM-4, NFR-5)
- [x] The help text and the exact grammar messages are named (DM-6, §16.1)
- [x] The pinned surfaces are named for the plan to schedule (Appendix E, §16)
- [x] Backward compatibility for a clean run is asserted on the `provider` branch, the mapped and unmapped entries, and exit 0, with the recorded per-source report/header extension, and the identity's row is declared unchanged (NFR-7, §8.5)
- [x] Determinism and single reads are quantified (NFR-1, AC-NFR1-1)
- [x] The mapping-stage disclosure DEC-11 introduces has its own acceptance criterion (AC-F1-3) with its exit class, and DEC-11 is referenced in F-1, §16, §16.1, and Appendix B
- [x] A refusal's output contract is exact: no proposal, human stdout without a proposal (summary on the diagnostic stream), and `--json` stdout carrying the error envelope and never `data` (AC-F2-3, NFR-6, §8.6, §16.2)
- [x] The all-unmapped total refusal names each admitted source and each of its unmapped names, with no count-only summary and no truncation (AC-F2-3, §16.1)
- [x] AC-F8-1 requires the line families and `data.report` only for the clean and partial verdicts, and only the single refusal summary (no report, no `data`) for a total refusal
- [x] The delivered exit-0 → `no-mappable-source` reversal is recorded as an accepted behaviour change in §8.5, NFR-7, AC-NFR7-1, and DEC-3, not as a parity claim
- [x] AC-F2-2 and AC-F2-1 carry "at least one name mapped" in their Givens, so the all-unmapped run belongs only to AC-F2-3
- [x] The every-named-`--file`-absent run is classified `no-mappable-source` (non-empty selected set, each skip `no-source`) in F-2, §8.6, AC-F2-3, DEC-3, Appendix A, and Flow 4
- [x] An over-cap skip names the declared bound it crossed on both the partial and the total-refusal verdicts — `migrate skipped:`, the partial summary, the refusal summary, the proposal and written header, and the `--json` row (DM-2, DM-5, §16.1, AC-F4-1, AC-F4-2, AC-F8-1)
- [x] A derived path segment that is a prototype key is disclosed `unmapped` and keeps the typed verdict, and path construction is own-property-safe with no observable `Object.prototype` mutation (F-1, DM-8, NFR-2, §21, AC-F1-3, AC-F5-1)
- [x] No implementation tasks, code-level instructions, or step-by-step delivery plan are present
- [x] TDR-0087 is cited as the governing record; TDR-0061 is scoped-superseded and not edited; the GH-374 evidence artifact is not rewritten
- [x] `## 26. DEFINITION OF DONE` is present with DOD-1..DOD-10 traced to acceptance criteria and to the delivery conventions
