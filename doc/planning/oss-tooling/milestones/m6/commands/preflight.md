---
ados_distribution: redistributable
---
# `preflight` — the checks that run before any reader

`preflight <ref>` is the tool step that runs before any reader meets a change and
again at admission to delivery, because the base may have moved while the change
waited. It checks the citations a lint cannot, searches the literals the change
moved, scans declared source paths for undeclared test or document pins, and
fails closed on the first miss with one deterministic mechanical identifier.

It writes no artifact byte on a pass. The one thing a run records is the
non-gating `gate.outcome` capsule event under the `verify` writer.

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
- The impact facts — the bounded offline reverse index over `tests/**` and
  `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**`
  and `doc/planning/**` except `doc/planning/oss-tooling/**` (5000 files and
  256 KiB per file), and the declared source paths under `packages/`,
  `scripts/`, `schemas/` or `.opencode/`. No network or model call is made, and
  absent impact facts make the impact check report `skipped` visibly.

## The ordered checks

Eight checks run in this declared order:

| # | Check | A miss is |
|---|---|---|
| 1 | Every cited fact's path exists and its anchor resolves | a mechanical `RFIND-`, exit 1 |
| 2 | Every cited version resolves through the injected resolver | a mechanical `RFIND-`, exit 1 |
| 3 | Every cited command runs once under the command policy and meets its declared exit | a miss; an off-allowlist vector is `change.command.not-allowed` |
| 4 | Every changed literal is searched across the repository, its tests, its CI and its documentation | every occurrence reported with its path and surface |
| 5 | Every named gate exists in the CI configuration | a mechanical `RFIND-`, exit 1 |
| 6 | Every criterion has a `proofs` entry | a mechanical `RFIND-` of category `coverage`, exit 1 |
| 7 | Every declared source path's identifiers and exported symbols are matched against the bounded offline reverse index over `tests/**` and `doc/**`; each pinning path must be declared in effective work paths, `proofs.tests` or `goal.docs` or answered in closed `work.impactAnswers` `{ path, reason }` | a miss of category `impact`, code `change.impact.undeclared`, field and subject the pinning path with the declared source path and linking identifier in detail; exit 1 |
| 8 | Every check of the ticket's typed block has an obligation | a mechanical `RFIND-`; an absent or malformed block is skipped visibly |

## Behaviour

- The run reads the contract once, checks the byte cap first, and stops
  reporting work only where a fact cannot be checked: a document that does not
  parse is a miss on the citation check and the later checks report `skipped`.
- A cited command is executed exactly once, through the confined runner: no
  shell, a `cwd` inside the worktree, a minimal credential-free environment,
  egress denied by default, no raw-API subcommand, a capped payload, and an
  origin of `tracker`, `author` or `tool`. A `tracker`-origin command must name a
  known gate or an existing test path. A refusal runs nothing and records its
  policy decision id.
- Every command the run executes or refuses appears in the reviewer's bundle
  with its origin and its bounded one-line result.
- The `docs:` candidates the run proposes are proposals. The author writes the
  value; the preflight never applies it.
- At admission the whole run repeats on the current base. The report names the
  tree it read, so a moved base is re-checked and never assumed.

## Recording

A run appends exactly one non-gating `gate.outcome` under the delivered `verify`
writer with the delivered `gateSet`/`headSha`/`gates` payload. A capsule refusal
is disclosed beside the unchanged verdict and never turns a pass into an artifact
write. No new capsule kind, envelope version or alias is introduced.

## Bounds

The human report is at most 200 lines and 32 768 UTF-8 bytes; a truncation names
the total and never changes the verdict. The machine payload stays
authoritative.

## Exit projection

A pass is success data (the eight check reports, every command, every literal
occurrence and the proposals). A miss exits 1 with its declared `change.*` code,
the field, and the deterministic mechanical `RFIND-` the author addresses; the
eighth ordered check reports the impact category and the `change.impact.undeclared`
code between `obligations` and `typed-block`.

## Related

- [Change lifecycle](../../../../../guides/change-lifecycle.md)
- [`contract`](contract.md), [`state`](state.md), [`decisions`](decisions.md)
