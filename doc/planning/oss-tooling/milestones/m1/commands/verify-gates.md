# verify gates(1)

Status: Delivered M0-S9; M1-S4 (GH-225) delivered and extends the gate
set to config-declared gates; GH-493 binds the appended single-target record
head to the resolved request's asserted source head; GH-568 adds the non-gating
held-landing evaluator hook after the battery; GH-421 adds the additive
`substituted-seats` name kind to the squash-preflight citation. Implemented contract.

## NAME

`verify gates` - evaluate all merge gates with citations.

## SYNOPSIS

```
<binary> verify gates <ref> [--head <sha>]
```

## DESCRIPTION

Runs the local gate battery for a change or PR: lifecycle finalization
(variant-aware), CI green on the pushed commit, push parity, owner-gate
scan, squash preflight, plus repo-declared gates from config (versioned
data). Every verdict cites its evidence. Catches red pipelines, missing
jobs, and vacuous greens.

`squash-preflight` carries the additive bounded `substituted-seats` name kind
(GH-421, TDR-0103) when `VerifyGatesFacts.substitutedSeats` is present:
`VERIFY_GATES_NAME_KINDS` and `GATE_NAME_KINDS["squash-preflight"]` include
`substituted-seats`, whose citation names each seat, provider and model moved
from and to, and the duration in seconds within
`VERIFY_GATES_MAX_CITATION_NAMES = 8` and `VERIFY_GATES_MAX_NAME_CHARS = 120`.
No substitutions yields byte-identical output, and no reason or second-review
policy gate is added.

A full battery evaluation that is not refused for narrowed suite breadth
appends one gate-verification record. On the single-target path its `headSha`
is the resolved single-request detail's asserted full-hex source head when that
detail resolves and asserts one, and the local checkout head otherwise; `merge`
matches that record head to the resolved request head. The `--head` mode
appends no record.

## OUTPUT

Text: one line per gate, `ok` or `failed` with the citation. Envelope
`data`: `overall` (pass, fail), `gates[]` (id, verdict, evidence refs:
pipeline id, SHA, tracker state at check time).

## EXIT STATUS

0 all gates pass; 1 a gate failed with citation; 2 platform faults or
state-unverified.

## EXAMPLES

```
$ <binary> verify gates GH-301 --json
{
  "schemaVersion": 1,
  "runId": "r_01J8ZP1B3K",
  "exitCode": 0,
  "timing": { "started": "2026-11-18T14:00:00Z", "durationMs": 2100 },
  "data": {
    "overall": "pass",
    "gates": [
      { "id": "lifecycle-finalization", "verdict": "ok", "evidence": "phases 11/11" },
      { "id": "ci-on-pushed-sha", "verdict": "ok", "evidence": "pipeline 44821 on 9f21c0e" },
      { "id": "push-parity", "verdict": "ok", "evidence": "local==remote" },
      { "id": "owner-gate-scan", "verdict": "ok", "evidence": "no unanswered asks" },
      { "id": "squash-preflight", "verdict": "ok", "evidence": "non-empty diff, base correct" }
    ]
  }
}
```

Vacuous green caught (missing job):

```
$ <binary> verify gates GH-305 --json | cat
{"data":{"overall":"fail","gates":[{"id":"ci-on-pushed-sha","verdict":"failed","evidence":"head pipeline 44829 has 9/10 expected jobs; job ts-tests absent"}]}}
```

## The CI-only head read (`--head <sha>`)

`--head <sha>` is a `gates`-only flag (neither `merge` nor `verify deploy` accepts
it). It evaluates the required checks for the named pushed head with **no open pull
request**: it resolves no delivery request, skips the lifecycle and pull-request
gates, and appends **no** gate-verification record and no capsule event, so a
CI-only evaluation never feeds `merge`'s freshness envelope. It answers the
delivered `verify gates` verdict — `pass`, `fail`, or `unknown` — with the delivered
CI outcome and reason tokens (`ci-green`, `ci-failed`, `ci-pending`, and the
delivered unresolved causes) for that head. The sync tail derives exactly one of
`green`, `red`, `pending`, or `unknown` from that read (`green` from `pass`; `red`
from `fail` with `ci-failed`; `pending` from `ci-pending` at the bound; `unknown`
from `unknown` or an unconfirmed read at the bound), so the derived labels are the
tail's decision vocabulary, not contract tokens. `--head` adds no verdict, reason,
or failure class.

## Held landing after the battery

After a full battery evaluation appends its gate-verification record — on every
outcome — the shipped composition invokes the pure held-landing evaluator once
as a non-gating hook; a hook failure never changes the verify gates verdict,
output or exit. When the folded state is `pr` and an open delivery request
exists, the evaluated head is the request's full-hex `sourceHeadSha` (the
record's `headSha` is bound to the resolved request head or the local checkout
head); the evaluator reads its own bounded CI evidence, records a `merge.held-landing`
held landing episode on red, clears on green, and once `merge.held-landing-budget` elapses
appends one owner-audience `decision-needed` question with deterministic id
`q-held-<changeRef>-<headSha12>` and the three merge-authority options
`resume lane with CI result`, `waive with fix ticket as reference`, and
`wait for named fix`. An earlier-state battery with no open request records no
held state and no wake. The pass needs no supervisor, coordinator tick or loop
cycle and never changes the battery record or verdicts.

## Engine-owned landing after the battery

The `verify gates` battery path is also one of the delivered write-capable
command paths that run the pure engine-owned landing pass once as a non-gating
hook after a full battery evaluation appends its gate-verification record; a
hook failure never changes the verdict, output or exit. The pass classifies a
change at folded state `pr` into `ready`, `gate` or `held` and appends one
`merge.landing-decision` record for the change and evaluated head. With
`landing.engine-owned` false (the default) the record is shadow-only and no
landing or wake occurs. With the flag true a `ready` class lands through the
delivered merge transaction; a `gate` class never lands and wakes once through
the delivered owner-audience `decision-needed` question
`q-landing-<changeRef>-<headSha12>` with the three ordered options `sign the
owner gate`, `waive with recorded reason`, and `bounce with resume prompt`; a
`held` class hands off to the delivered GH-568 held-landing evaluator and its
`merge.held-landing-budget` `q-held-<changeRef>-<headSha12>` wake. The gate
question surfaces on `jaiship status` typed-questions, the board ASKS section,
the lane brief and `blockers list`, and Mode A `@ceo` observes it on its next
status typed-questions iteration. The pass reads no landing class of its own,
adds no flag, and preserves the delivered battery verdicts and exit projection.

## ERRORS

`verify.gate.<id>.failed`, `verify.ci.vacuous-green`,
`verify.ci.job-missing`.

## SEE ALSO

[verify-change.md](verify-change.md), [merge.md](merge.md)

## HELP

`<binary> verify-gates --help` prints usage, options, at least one example, exit codes,
and a see-also pointer. Root `<binary> --help` and `<binary> --version` are
self-description only: zero state, network, git, or configuration reads and
zero writes. The executable is a non-installed Bun bin; see the
[man page](../man-page.md).

