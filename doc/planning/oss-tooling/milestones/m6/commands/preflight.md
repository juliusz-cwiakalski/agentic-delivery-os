---
ados_distribution: redistributable
---
# `preflight` — the checks that run before any reader

`preflight <ref>` is the tool step that runs before any reader meets a change and
again at admission to delivery, because the base may have moved while the change
waited. It checks the citations a lint cannot, searches the literals the change
moved, scans declared source paths for undeclared test or document pins, and
fails closed on the first miss with one deterministic mechanical identifier.

It writes no change artifact byte on a pass: no contract, open-items or finding
file is written. The bounded disposable git-ignored check cache at
`<changeFolder>/.local/preflight-check-cache.json` (at most 8 entries and 65,536
serialized bytes) is the only file exception, and cache failures are non-gating.
The one thing any run records is the non-gating `gate.outcome` capsule event
under the `verify` writer; its payload is unchanged. The literal search excludes
the resolved live change folder and `.local/**` scratch/cache per DEC-08, so
lifecycle, report and cache files never contribute occurrences or `filesRead`.
An invalid declared `verify.preflight-max-concurrent-commands` cap is refused
`config.value.invalid` at the command envelope with its registered config kind,
runs no check, and records a non-admitting `gate.outcome`.

## Help and version

```text
jaiship preflight --help
jaiship --version
```

## Grammar

```text
jaiship preflight <ref>
```

One positional work-item reference and no flags of its own. The global `--json`,
`--verbose` and `--pretty` flags are accepted; `--json` is how a reader consumes
the ordered checks.

## Inputs

- `<ref>` — the tracker reference whose change folder holds the contract.
- The changed-literal set — derived by the tool from the contract's declared
  paths and the diff. It has no contract field: the closed schema refuses one.
- The version resolver — the one local source a cited version is resolved
  against. No registry is invented and no network is read.
- The impact facts — the bounded offline corpus over `tests/**` and `doc/**`
  excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**` and
  `doc/planning/**` except `doc/planning/oss-tooling/**` (5000 files and 256 KiB
  per file) and the declared source paths under `packages/`, `scripts/`,
  `schemas/` or `.opencode/` with a source-like extension. Declared source paths
  are read without the 256 KiB cap and production tokenizes corpus files once per
  composition into a cached token-to-files map; the scan derives only locally
  declared exported symbols including generators and three-or-more-segment
  dotted contractual-code literals, suppresses identifiers matching more than
  three corpus files (the three-file ubiquity cutoff), bounding false positives
  without live corpus-count or exact-pin-total claims.
  `ImpactFacts.diagnostics()` returns `ImpactScanDiagnostics { scannedFiles,
  truncated, skippedOversize }`, derived lazily from the first lookup and
  skipped when nothing is scanned, and its truncation and sorted oversized skips
  render in the impact check detail through the shared `impactBoundsDetail`
  helper. No network or model call is made, and
  absent impact facts make the impact check report `skipped` visibly.

## The ordered checks

Eight checks run in this declared order:

| # | Check | A miss is |
|---|---|---|
| 1 | Every cited fact's path exists and its anchor resolves | a mechanical `RFIND-`, exit 1 |
| 2 | Every cited version resolves through the injected resolver | a mechanical `RFIND-`, exit 1 |
| 3 | Every cited command runs once under the command policy on a cold or re-run `commands` check and meets its declared exit, concurrently in a bounded worker pool under `verify.preflight-max-concurrent-commands` (default 2, preserving citation order, each command keeping its declared `timeoutMs` bound or the 120000 ms default); a reused check executes none and reports `durationMs` 0; a rejected `runCommand` stops workers pulling further citations and propagates the rejection unchanged | a miss; an off-allowlist vector is `change.command.not-allowed` |
| 4 | Every changed literal is searched across the repository, its tests, its CI and its documentation, excluding the resolved live change folder and `.local/**` scratch/cache per DEC-08 so lifecycle, report and cache files never contribute occurrences or `filesRead` | every occurrence reported with its path and surface |
| 5 | Every named gate exists in the CI configuration | a mechanical `RFIND-`, exit 1 |
| 6 | Every criterion has a `proofs` entry | a mechanical `RFIND-` of category `coverage`, exit 1 |
| 7 | Every declared source path's locally declared exported symbols and three-or-more-segment dotted contractual-code literals are matched whole-token against the bounded offline corpus over `tests/**` and `doc/**` (declared sources read without the 256 KiB cap; corpus bounded at 5000 files and 256 KiB per file; identifiers matching more than three corpus files suppressed by the three-file ubiquity cutoff); each pinning path must be declared in effective work paths, `proofs.tests` or `goal.docs` or answered in closed `work.impactAnswers` `{ path, reason }` with a trimmed non-empty one-line reason | a miss of category `impact`, code `change.impact.undeclared`, field and subject the pinning path with the declared source path and linking identifier in detail from `impactPinDetail`; exit 1 |
| 8 | Every check of the ticket's typed block has an obligation | a mechanical `RFIND-`; an absent or malformed block is skipped visibly |

## Behaviour

- The run reads the stored contract and the `.local` cache scratch directory
  and no other change artifact, checks the byte cap first, and stops reporting
  work only where a fact cannot be checked: a document that does not parse is a
  miss on the citation check and the later checks report `skipped`.
- A cited command is executed exactly once on a cold or re-run `commands` check,
  through the confined runner: no shell, a `cwd` inside the worktree, a minimal
  credential-free environment, egress denied by default, no raw-API subcommand, a
  capped payload, and an origin of `tracker`, `author` or `tool`. A
  `tracker`-origin command must name a known gate or an existing test path. A
  refusal runs nothing and records its policy decision id. A reused `commands`
  check executes none of its cited commands and reports `durationMs` 0 on the
  check and every command record.
- A cited command's contract command spec (a `work.commands` definition or inline
  phase/step verify or obligation spec) may declare an optional `timeoutMs`
  positive integer in 1..600000 ms; an absent declaration keeps the 120000 ms
  default, and a declared bound applies per cited command to that citation only
  through the delivered command-policy runner in preflight, obligation run and
  obligation mutation, with no allowlist, `cwd`, environment or egress widening.
  The commands cache projection includes each citation's `timeoutMs`, so a
  contract revision that changes only `timeoutMs` re-runs the `commands` check
  under the new declared bound.
- Cited commands run concurrently in a bounded worker pool under
  `verify.preflight-max-concurrent-commands` (integer >= 1, shipped default 2,
  refused `config.value.invalid` at that key before any check runs), preserving
  citation order in `report.commands` and the `commands` check while each child
  keeps its declared `timeoutMs` bound or the 120000 ms default bound. An invalid declared cap is refused
  `config.value.invalid` at the command envelope with its registered config kind
  (never `fallback.internal`), runs zero checks, and records a non-admitting
  `gate.outcome` whose eight gates each carry verdict `error` and reason
  `config.value.invalid` while the payload keys stay `gateSet`, `headSha` and
  `gates`; a rejected `runCommand` stops workers pulling further citations and
  propagates the rejection unchanged, leaving later citations uninvoked.
- Passing non-tracker check results are reused from the bounded disposable
  git-ignored cache keyed by the check id, that check's document projection and
  the production input fingerprint over HEAD tree content plus uncommitted
  working-tree changes outside the change folder; tracker-derived `typed-block`
  and every miss, error or skipped result are never reused, the change folder's
  tool-written lifecycle files are carved out of the commands hash, a cited
  command vector naming a change-folder path is never reused, and a missing or
  corrupt entry re-runs the check. Every check reports additive `durationMs`
  (0 without an injected clock or on a reused check) and `disposition`
  (`re-run` or `reused`), and a warm report equals the fresh report modulo
  `disposition` and `durationMs`. The literal search excludes the resolved live
  change folder and `.local/**` scratch/cache per DEC-08, so warm equals fresh
  at the same inputs including `report.literals` with the populated cache file
  present and lifecycle, report and cache files never contribute occurrences or
  `filesRead`.
- Every command the run executes or refuses appears in the reviewer's bundle
  with its origin and its bounded one-line result.
- The `docs:` candidates the run proposes are proposals. The author writes the
  value; the preflight never applies it.
- At admission the whole run repeats on the current base. The report names the
  tree it read, so a moved base is re-checked and never assumed.
- The `impact` check shares `impactInputOf(document)` and `impactPinDetail(pin)`
  with the write refusal and `lint change` step 4, plus the shared
  `impactBoundsDetail(diagnostics, corpusFileCap)` helper, and one answer type
  declaration is aliased as `ContractImpactAnswer` and `ImpactAnswer`. When
  `ImpactScanDiagnostics` reports truncation at the 5000-file cap or sorted
  oversized corpus skips, the impact check detail renders the truncation and
  each skipped path; clean diagnostics omit the detail, and `lint change` reports
  the same bounds as the non-gating `change.impact.bounded` warning at field
  `work` through `impactBoundsDetail` using the injectable corpus file cap.

## Recording

Every check report carries additive non-negative integer `durationMs` (0 when no
clock is injected or the check is reused) and a `disposition` of `re-run` or
`reused`; every reviewer command record carries additive `durationMs` (0 on a
reused `commands` check), rendered in the human report. The bounded disposable
git-ignored check cache lives at `<changeFolder>/.local/preflight-check-cache.json`
(at most 8 entries and 65,536 serialized bytes); its fingerprint covers HEAD tree
content plus uncommitted working-tree changes outside the change folder, carves
the tool-written change-folder lifecycle files (`events.jsonl` including
`contract.written` and `gate.outcome` appends, the `chg-<ref>-` pm-notes,
open-items and handovers stores, `candidates/**`, `readiness-review/**`,
`code-review/**`, `.local/**` and any other tool-written report) out of the
commands hash, never reuses tracker-derived `typed-block` or any non-pass result,
never reuses a check whose cited command vector names a change-folder path, and
re-runs on a missing or corrupt entry; cache failures are non-gating. A warm run
equals the fresh run modulo `disposition` and `durationMs` across the whole
report. At the same inputs including `report.literals` with the populated cache
file present, the literal search excludes the resolved live change folder and
`.local/**` scratch/cache per DEC-08 so lifecycle, report and cache files never
contribute occurrences or `filesRead` and warm equals fresh. A rejected
`runCommand` stops workers pulling further citations and propagates the
rejection unchanged. An invalid declared
`verify.preflight-max-concurrent-commands` cap is refused `config.value.invalid`
at the command envelope with its registered config kind, runs no check, and
records a non-admitting `gate.outcome` whose eight gates each carry verdict
`error` and reason `config.value.invalid` while the payload keys stay `gateSet`,
`headSha` and `gates`; recorded-outcome `step done` admission and the workflow
`preflightPassed` guard do not read it as passing.
A run appends exactly one non-gating `gate.outcome` under the delivered `verify`
writer with the delivered `gateSet`/`headSha`/`gates` payload (unchanged, with no
duration or cache data). A capsule refusal is disclosed beside the unchanged
verdict and never turns a pass into an artifact write. No new capsule kind,
envelope version or alias is introduced.

## Bounds

The human report is at most 200 lines and 32 768 UTF-8 bytes; a truncation names
the total and never changes the verdict, and the 200-line/32,768-byte bounds are
unchanged. The machine payload stays authoritative. Cited commands run
concurrently under `verify.preflight-max-concurrent-commands` (integer >= 1,
shipped default 2, refused `config.value.invalid` at that key otherwise), each
child keeping its declared `timeoutMs` bound or the 120000 ms default bound. An invalid declared cap
is refused `config.value.invalid` at the command envelope with its registered
config kind, runs no check, and records a non-admitting `gate.outcome`; a
rejected `runCommand` stops workers pulling further citations; and the literal
search excludes the resolved live change folder and `.local/**` scratch/cache
per DEC-08 so warm equals fresh at the same inputs including `report.literals`.
The check cache stays within 8 entries and 65,536 serialized bytes. Only without
an injected clock and without a cache does identical input produce byte-identical
output.

## Exit projection

A pass is success data (the eight check reports, every command, every literal
occurrence and the proposals). A miss exits 1 with its declared `change.*` code,
the field, and the deterministic mechanical `RFIND-` the author addresses; the
eighth ordered check reports the impact category and the `change.impact.undeclared`
code between `obligations` and `typed-block`, with the declared source path and
linking identifier from `impactPinDetail` in the miss detail and
`ImpactScanDiagnostics` bounds in the check detail.

## Related

- [Change lifecycle](../../../../../guides/change-lifecycle.md)
- [`contract`](contract.md), [`state`](state.md), [`decisions`](decisions.md)
