# retro(1)

Status: Delivered M1-S8 (GH-232); the scoped `retro report --level window`
held-landing listing is delivered by GH-568, the window landing-shadow
comparison (`landingShadow`, `landingShadowOmitted`, `landingShadowCounts`) is
delivered by GH-565, the additive read-only context-trace source with
`retro collect --change <ref>` targeting is delivered by GH-556, and the
read-only `retro conflicts <ref> --base <base>` conflict-prediction audit is
delivered by GH-442 (this page stays the M1 snapshot; the M2 page is the
reference). Implemented contract.

## NAME

`retro` - the retro evidence pipeline: collect, report, and the read-only
conflict-prediction audit `conflicts`.

## SYNOPSIS

```
<binary> retro collect [--level <name>] [--change <ref>]
<binary> retro report [--level <name>] [--json]
<binary> retro conflicts <ref> --base <base> [--json]
```

## DESCRIPTION

Runs retro levels on demand per concepts/retrospectives.md. Evidence
comes from the independent sidecar: a separate append-only artifact
family a delivery agent cannot write, keyed-chain verified on every
read, with collector trace ids, collection windows, and pipeline-truth
checks. Malformed entries classify in-band with every valid entry
preserved. The validated retro registry declares levels R1-R6; `change` (R1) is implemented
for collect and report, and an omitted `--level` defaults to it.
`retro report --level window` is implemented as the scoped held-landing listing;
`retro collect --level window` and the other declared-but-unimplemented levels
still refuse with a hint naming the owning story. A collect with no eligible
uncollected target is an explicit exit-0 `no-target` success, not a vacuous run.

`context-trace` is the eighth evidence source: read-only collection over held
root session trees including harness-spawned delegate child sessions, folded into
bounded `delivery.retro.context-trace.v1` summaries and classified
`delivery.retro.context-trace-absent.v1` records. `retro collect --change <ref>`
targets a completed or in-flight change explicitly (in-flight uses the
`nowMs - 3_600_000` window), appends additively on re-collect, and refuses an
unknown ref with `input.value.rejected` before any write. `--change` is accepted
only by collect: `retro report --change` and `retro action --change` refuse
`input.value.rejected`, and `--ref` stays undeclared.

The GH-442 `retro conflicts <ref> --base <base>` audit recomputes each landed
change's recorded conflict prediction through the delivered engine against the
actual landed diffs since the audited change's own base commit date when its
recorded base facts resolve, else since the `--base` commit date as the
documented fallback, and reports the mispredictions, the design-pack rate and
the learning signal; an empty changed-path read is the `empty-diff` absence and
the audited change's own `doc/changes/**` change folder never counts as
undeclared drift. It never gates a merge, exits 0 on every data outcome, writes
nothing, and reports missing data as a classified absence row, never as zero.
The M2 page is the audit's reference page.

Evidence export is a bounded library/engine surface in M1; the command
surface carries no export verb.

## OUTPUT

Collect `data`: `level`, `outcome` (`collected` | `no-target`),
`selection`, `counts`, and (for a collected run) `runId` and `truth`.
Report `data`: `level`, `findings[]`, `followThrough[]`, and
`evidenceRefs[]` (plus the optional `spend` citation; for `--level window`
also `heldLandings`, `heldLandingsOmitted`, `landingShadow`,
`landingShadowOmitted` and `landingShadowCounts`). Findings carry `kind`, `text`,
and evidence refs; follow-through entries carry `action`, `verdict` (`verified`
| `unverified` | `unknown`), and an optional artifact ref. Conflicts `data`
(see the M2 page for the full surface) is `delivery.retro.conflict-audit.v1`:
the audited change, the declared-path drift, one row per classified peer
(confirmed/mispredicted with the recorded prediction beside the actual shared
paths, or absence with exactly one closed reason), the coverage census,
`falseSerialize`, `diffPathsOmitted`, `mispredictionRate` (`null` on a zero
denominator — absence, never zero), the `mispredicted` flag and the
report-only `learningSignal`; the audit never gates a merge and writes
nothing.

### Context report section

When the selected run has context records, report `data` adds the optional
`context` section: `roles[]` sorted by role (root and delegate roles alike)
and `absent[]` deduped by harness, reason and code with summed sessions. Each
role carries `role`, `sessions`, `turnsBeforeFirstWrite`, top-five
`mostReadPaths`, `readsTotal`, `searches`, `searchShare` (4 decimals or 0),
aggregated sorted `edits`, `repeatSessions`, `repeatSessionReads`,
`alreadyReadReads`, `alreadyReadShare` (4 decimals or 0), `bundleComparison`
(`available` | `unavailable`), and `unservedPaths`. Bundle comparison resolves
the stored role through `RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT`, so
`readiness-reviewer` compares against the `pre-code-reader` mandatory bundle.
`retro report --level window` adds `changes[]` and aggregates per role across
contributing changes while preserving the six delivered window keys; when no
context records exist, `context` is omitted and delivered `data` and human
output stay unchanged. Human output renders the additive context section only
when `context` is present.

### Window held-landing listing

`retro report --level window` reads the bounded `merge.held-landing:` records
through an injected bounded state-store read and returns `heldLandings[]`
(`ref`, `headSha`, `heldSince`, `ageMs`, `failureClass`, `failingChecks`,
`status`, optional `wakeQuestionId`) and `heldLandingsOmitted`. Episodes are
grouped by ref/headSha/heldSince with the newest sequence winning, sorted by
`heldSince` descending then ref, and capped at `RETRO_MAX_HELD_EPISODES` (100)
newest episodes. An open episode's age is `nowMs` minus `heldSince`; a cleared
episode uses its cleared-record `ageMs`. An unreadable held-landing read yields
empty `heldLandings`, `heldLandingsOmitted: 0`, and evidence reference
`held-landings:unreadable`. `retro collect --level window` keeps the
owning-story refusal and appends no record.

### Window landing-shadow comparison

`retro report --level window` also compares engine shadow decisions with the
CEO outcome: it reads the bounded `merge.landing-decision:` records through the
injected state-store read and returns `landingShadow[]` (per entry `ref`,
`headSha`, `class`, `engineAction`, `ceoDecision`, `agreement`),
`landingShadowOmitted` and `landingShadowCounts` (`agree`, `disagree`,
`unobserved`). The listing is capped at `RETRO_MAX_LANDING_SHADOWS` (100)
newest records by `recordedAt` then ref. An unreadable read yields an empty
listing, omitted 0, zero counts and the evidence reference
`landing-shadow:unreadable`.

The closed `ceoDecision` vocabulary is
`landed|signed|waived|bounced|held|unobserved`, derived by one declared
precedence from `merge.transaction` (`merged` -> `landed`), `merge.waiver`
(`waived`), answered gate questions `q-landing-<changeRef>-<headSha12>` (`sign
the owner gate` -> `signed`, `waive with recorded reason` -> `waived`, `bounce
with resume prompt` -> `bounced`), answered held questions
`q-held-<changeRef>-<headSha12>` (`resume lane with CI result` -> `bounced`,
`waive with fix ticket as reference` -> `waived`, `wait for named fix` ->
`held`), and a `merge.held-landing` held record (`held`); unknown answer
choices fall through and no matching record derives `unobserved`. The closed
agreement table marks a `ready/land` decision agreeing on landed only, a
`gate/wake` decision agreeing on signed, waived, bounced and landed, a
`held/hold` decision agreeing on held only, and an `unobserved` decision as
`unobserved`. The window additions are additive on the report data; the four
delivered report keys plus optional spend stay intact, and `retro collect
--level window` keeps its owning story refusal at exit 1.

## EXIT STATUS

0 collected, reported, an explicit `no-target` collect, or any conflicts
audit data outcome (the audit never blocks a merge); 1 malformed
evidence entry, a detected chain break (sidecar or consumed audit
domain), a vacuous run, an input/permission refusal, or a conflicts
refusal (uncomposed audit facts, unresolvable base or audited ref); 2
evidence store unreachable (torn store, missing key material) or a
write refused outside the collector seam.

## EXAMPLES

```
$ <binary> retro collect --change GH-556
$ <binary> retro report --level change --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "r_01J8ZY6A3X",
  "exitCode": 0,
  "timing": { "totalMs": 950 },
  "data": {
    "level": "change",
    "findings": [
      { "kind": "retro-note", "text": "atomic phase commits eliminated hand-crafted messages", "evidenceRefs": ["ev-2211"] },
      { "kind": "truth-check", "text": "dangling evidence ref ev-2263", "evidenceRefs": [] }
    ],
    "followThrough": [
      { "action": "port park-exactness check to docs", "verdict": "verified", "artifactRef": "PR 344" }
    ],
    "evidenceRefs": ["ev-2211", "ev-2214"]
  }
}
```

## ERRORS

`retro.evidence.malformed-entry` (classified in-band; valid entries
preserved), `retro.evidence.tamper-flagged` (a keyed chain failed
verification; altered records are never served as verified),
`retro.truth.vacuous-run` (the collection executed and produced zero
collector records), `retro.evidence.denied` (a write outside the
collector seam was refused). Store-level damage reuses the existing
`state.store.torn`, `state.keys.missing`, and `state.permission.denied`
rows with their delivered projections.

## SEE ALSO

[closeout.md](closeout.md), [spend.md](spend.md), [state.md](state.md)

## HELP

`<binary> retro --help` prints usage, options, at least one example, exit codes,
and a see-also pointer. Root `<binary> --help` and `<binary> --version` are
self-description only: zero state, network, git, or configuration reads and
zero writes. The executable is a non-installed Bun bin; see the
[man page](../man-page.md).

