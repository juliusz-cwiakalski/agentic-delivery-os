# verify gates(1)

Status: Delivered M0-S9; M1-S4 (GH-225) delivered and extends the gate
set to config-declared gates; GH-493 binds the appended single-target record
head to the resolved request's asserted source head. Implemented contract.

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

