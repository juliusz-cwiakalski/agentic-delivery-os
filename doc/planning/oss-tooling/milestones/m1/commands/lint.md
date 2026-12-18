# lint(1)

Status: M0 shipped (M0-S10); plan target shipped in GH-226 (M1-S13);
both-target divergence detection shipped in M4-S11 (GH-349); the `change`
target over one stored contract shipped in GH-435.
Delivered contract.

## NAME

`lint` - document conformance: pm-notes, delivery registry, plans, the one
stored contract.

## SYNOPSIS

```
<binary> lint <ref> [--pm-notes] [--registry]
<binary> lint <ref> --open-items
<binary> lint plan <ref>
<binary> lint change <ref>
```

## DESCRIPTION

Schema and format conformance at write time for pm-notes and the
delivery registry (M0) and the machine-readable delivery plan (M1-S13).
Verify is evidence against reality; lint is schema and format.

With both targets selected (`lint <ref> --pm-notes --registry`), the run also
compares the two surfaces once both conformance checks pass: for every phase the
ledger holds a transition for, the document's `completed` must equal the
registry fold's. The first disagreement is `lint.phases.divergent`, naming the
phase and both values; the rule reports and never repairs, writes nothing,
takes no fence, and reads no clock. A phase with no ledger history and a
document-only completion are out of scope, so `verify change` is unaffected.

`lint change <ref>` runs nine steps in order over the one stored contract
(`chg-<ref>-contract.yaml`) and stops at the first failure: parse and schema,
identifiers, the proof join, paths, commands, secrets, shape, provenance and
measures. A failure writes no artifact byte and returns the deterministic
mechanical `RFIND-` in the envelope; every step is reported in the declared
order and a skipped step names that the first failure stopped it. Warnings - an
undeclared diff path, a verify command with no mirrored CI job, a flag
escalation, a measure over its guide - are reported and never change the exit.
Either verdict appends exactly one non-gating `gate.outcome` under the delivered
`verify` writer with the delivered `gateSet`/`headSha`/`gates` payload; no
capsule kind, envelope version or alias is added. The report echoes each work
phase's effective scope, the mirrored and missing CI jobs, and the surface-map
read verified-empty until T4, so `change.map.protected` and
`change.map.narrowed` are declared and unreachable in this version. The lint
never runs a cited command; executing one is the preflight's job and the command
policy's. Step 4 also consults the bounded offline reverse index over `tests/**`
and `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**`
and `doc/planning/**` except `doc/planning/oss-tooling/**` (5000 files and 256 KiB
per file) for declared source paths under `packages/`, `scripts/`, `schemas/` or
`.opencode/`. The scan takes only locally declared exported symbols and
three-or-more-segment dotted contractual-code literals (local names, comments,
prose, arbitrary strings or keys and re-export barrels are never identifiers);
`export function*` and async generator declarations are included. It
suppresses any identifier matching more than three corpus files (three-file
ubiquity cutoff, bounding false positives without live corpus-count or
exact-pin-total claims), reads declared
source paths without the 256 KiB cap, and shares `impactInputOf(document)` and
`impactPinDetail(pin)` with the write refusal and preflight (one answer type
aliased `ContractImpactAnswer`/`ImpactAnswer`). An undeclared and unanswered pin
fails step 4 with
`change.impact.undeclared`, field the pinning file path, identifier the linking
identifier and detail naming the declared source path; a path declared in
effective work paths, `proofs.tests` or `goal.docs` or answered in the closed
`work.impactAnswers` `{ path, reason }` field clears the finding (the reason is
trimmed non-empty one-line text with no leading or trailing whitespace; empty,
whitespace-only, leading/trailing-whitespace or multi-line reasons are
`change.schema.invalid` at `work.impactAnswers[i].reason`). When `ImpactScanDiagnostics`
reports truncation at the 5000-file cap or sorted oversized corpus skips, step 4
records the non-gating `change.impact.bounded` warning at field `work` naming the
truncation and each skipped path, and the preflight `impact` check detail renders
the same bounds. Diagnostics are derived lazily and the shared
`impactBoundsDetail` helper renders the same bounds. The nine steps remain unchanged.

### open-items target

`<binary> lint <ref> --open-items` checks schema conformance and canonical
emission of the tool-written open-items store
(`chg-<ref>-open-items.yaml`). It never repairs. The verdict is `valid` or
`absent`; an absent file is verified-empty, not a failure. Envelope `data`: `target` (`open-items`),
`changeRef`, `verdict`, and `file` on `valid`. An unreadable or schema-invalid
file is refused `change.schema.invalid`; a document that does not re-emit its
canonical bytes is refused `change.canonical.diverges`.

## OUTPUT

Text: per-document verdicts. Envelope `data` for the plan target:
`changeRef`, `target` (`plan`), `documents[]` (path, verdict
`valid | invalid | unreadable`, errors[] with code, location, detail).
The pm-notes and registry targets keep their existing payloads.

Envelope `data` for the change target: `changeRef`, `file`, `verdict`
(`pass | fail`), `reachedStep`, `steps[]` (`id`, `status`
`pass | fail | skipped`, `findings[]`, `warnings[]`), `findings[]` (code, field,
identifier, detail), `warnings[]` (kind, field, detail), `counts` by code,
`finding` (`RFIND-<nn>`), `mirrors` (`mirrored`, `missing`), `map`
(`verified-empty`, `T4`, the two declared codes), `diff` (`read | unreadable`
plus the paths), `scope[]` (per phase: `phase`, `paths`) and `shape` (phases,
active flags, escalations), with the `gate.outcome` disclosure beside it.

## EXIT STATUS

0 conformant, or a conformant run with warnings; 1 non-conformant (a classified
finding, including `lint.phases.divergent`); 2 unreadable (classified).

## EXAMPLES

```
$ <binary> lint change GH-435
{
  "verdict": "pass",
  "reachedStep": "measures",
  "counts": {},
  "warnings": [],
  "mirrors": { "mirrored": ["bun test tests/behaviour/probe.test.ts"], "missing": [] }
}
```

```
$ <binary> lint GH-301 --json
{
  "schemaVersion": 1,
  "runId": "r_01J8ZX4S3P",
  "exitCode": 0,
  "timing": { "started": "2026-11-18T10:35:00Z", "durationMs": 55 },
  "data": {
    "documents": [
      { "path": "doc/changes/2026-11/.../chg-GH-301-pm-notes.yaml",
        "verdict": "valid", "errors": [] }
    ]
  }
}
```

## ERRORS

`lint.notes.malformed`, `lint.keys.missing`, `lint.variant.unknown`,
`lint.phases.incomplete`, `lint.target.missing`, `lint.phases.divergent`,
`lint.document.unreadable`, and the shared plan identities
`plan.schema.invalid`, `plan.tier.unknown`, `plan.format.legacy-markdown`,
`plan.artifact.missing`.

The change target raises only the `change` kind's closed rows:
`change.schema.invalid`, `change.budget.exceeded`, `change.id.duplicate`,
`change.ref.unresolved`, `change.coverage.missing`,
`change.obligation.unpinned`, `change.phase.title.invalid`,
`change.paths.out-of-scope`, `change.paths.unmodified`, `change.map.protected`,
`change.map.narrowed`, `change.command.not-allowed`,
`change.secret.detected`, `change.canonical.diverges`,
`change.provenance.missing` and `change.impact.undeclared`. It mints no row of its own; a warning uses one of
the eight kinds `change.paths.undeclared`, `change.paths.not-started`,
`change.paths.capped`, `ci-mirror-missing`, `flag-escalation`, `measure`,
the phase-subject weak warning and `change.impact.bounded`,
and is never a gate. `change.impact.bounded` reports `ImpactScanDiagnostics`
corpus truncation at the 5000-file cap and sorted oversized corpus skips at field
`work` without changing the exit code; the impact scan shares the narrowed
derivation (locally declared exported symbols and three-or-more-segment dotted
contractual-code literals, including generator declarations, three-file
ubiquity cutoff, deterministic bounded scan without live corpus-count or
exact-pin-total claims),
uncapped declared-source reads, trimmed non-empty answer reasons and the
`impactInputOf`/`impactPinDetail` helpers with the write refusal and preflight. Diagnostics are derived lazily and the shared `impactBoundsDetail` helper renders the same bounds. `change.paths.unmodified` applies only once delivery has
started (at least one declared write path is in the diff); before then the run
reports `change.paths.not-started`. An unreadable milestone source applies no
milestone rule and is disclosed as `the milestone source is unreadable; the
milestone rule was not applied`.

## SEE ALSO

[plan.md](plan.md), [phase.md](phase.md), [verify-change.md](verify-change.md)

## HELP

`<binary> lint --help` prints usage, options, at least one example, exit codes,
and a see-also pointer. Root `<binary> --help` and `<binary> --version` are
self-description only: zero state, network, git, or configuration reads and
zero writes. The executable is a non-installed Bun bin; see the
[man page](../man-page.md).

