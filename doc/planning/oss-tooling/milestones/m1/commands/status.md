# status(1)

Status: delivered (M0-S6 shipped; M1-S10 attention-state expansion delivered).

## NAME

`status` - one bounded, ranked digest of the delivery world; the first
call of every session.

## SYNOPSIS

```
<binary> status [--repo <path>]... [--json]
```

## DESCRIPTION

Artifact-verified collectors render nine fixed sections in order:
tracker, changes and pull requests, CI, lanes or queue, providers, parked
work, ready-to-merge, spend, and typed-questions. Each section carries a closed
state (`observed`, `degraded`, `unknown`, `unavailable`, `not-delivered`),
bounded evidence, counts, and an explicit truncation marker.

Attention-state coverage groups and ranks findings by a closed
finding-code registry with per-code severity, so four red CI runs on the
declared primary branch render as one job (`ci.red-on-main` × 4), not
four. The tracker exposes tri-state hygiene assertions (epic membership,
story points, in-sprint), owner-gate ages and `slaState`, and parked
re-entry conditions. Ready-to-merge is a ranked action list that reuses
the queue-ready merge-ready/review-pending classification. The lane
attention-state vocabulary is declared while the section reports its
existing not-delivered gap. The spend section is fed by the spend read
side's state-log fold and reports observed or unknown; typed questions
render the verified blocker ledger's open questions under the channel's
shared ranking.

The command is read-only: at most three network reads (issues, pull
requests, check-runs for the checkout HEAD), one park fold, and one
configuration resolve. Partial collection is reported in-band, never
silent. There is no `--watch` flag; live subscription belongs to the
daemon story.

## OUTPUT

Text: one line per section in fixed order, then the attention rollup
(at most three severity-ordered finding groups, then `+N`). The optional
header appears only when the repository binding is observed and the SHA
resolved. Human output is at most 32 lines and 6144 UTF-8 bytes.

Envelope `data`: `schemaVersion`, `generatedAt`, `repository`, `summary`
(with per-state counts, `actionable`, `findingsTotal`, and
`placeholderSectionCount`), and `sections[]`. Each section carries `id`,
`title`, `state`, `evidence`, `counts`, `truncated`, its section-specific
items, and an optional `findings[]` of `{ code, severity, count,
members[], evidenceRef }`. Findings are identities, codes, and counts
only; members are never titles or payloads. A failed or unresolved read
emits no finding for its section.

## EXIT STATUS

0 digest rendered (degraded, unknown, unavailable, and not-delivered
sections are digest data and still exit 0); 1 rejected invocation
(`fallback.invocation`); 2 containment failure (`fallback.internal`).
The digest never exits 1 because a finding exists.

## EXAMPLES

```
$ <binary> status --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "run-01J8ZR8M6T",
  "exitCode": 0,
  "timing": { "totalMs": 42 },
  "data": {
    "schemaVersion": "delivery.status.v1",
    "generatedAt": "2026-11-18T09:00:12Z",
    "summary": {
      "sections": 9, "observed": 8, "degraded": 0, "unknown": 0,
      "unavailable": 0, "notDelivered": 1, "actionable": 12,
      "findingsTotal": 1, "placeholderSectionCount": 0
    },
    "sections": [
      { "id": "tracker", "state": "observed" },
      { "id": "ci", "state": "observed", "findings": [
        { "code": "ci.red-on-main", "severity": "high", "count": 4,
          "members": ["44827", "44828", "44829", "44830"],
          "evidenceRef": "44827" }
      ] },
      { "id": "ready-to-merge", "state": "observed", "items": [
        { "ref": "GH-301", "class": "merge-ready",
          "sourceRef": "feat/GH-301/status", "targetRef": "main-tools",
          "reviewState": "observed", "ciResult": "succeeded" }
      ] },
      { "id": "spend", "state": "observed", "spend": {
        "state": "observed", "captured": true,
        "tokensByClass": { "input": 123, "output": 52, "reasoning": 7,
          "cacheRead": 2, "cacheWrite": 1 },
        "restarts": 0, "ratio": 1
      } },
      { "id": "typed-questions", "state": "observed" }
    ]
  }
}
```

## ERRORS

Section failures are digest data, not command failures. Only
`fallback.invocation` (exit 1) and `fallback.internal` (exit 2) can fail
the command. No status-collector error identity is emitted by the
digest.

## SEE ALSO

[queue.md](queue.md), [blockers.md](blockers.md), [brief.md](brief.md)

## HELP

`<binary> status --help` prints usage, options, at least one example, exit codes,
and a see-also pointer. Root `<binary> --help` and `<binary> --version` are
self-description only: zero state, network, git, or configuration reads and
zero writes. The executable is a non-installed Bun bin; see the
[man page](../man-page.md).


## Landing gate wake questions

The `typed-questions` section renders the durable owner-audience
`decision-needed` question `q-landing-<changeRef>-<headSha12>` appended once by
the engine-owned landing pass when a change classifies `gate`. It carries the
three ordered options `sign the owner gate`, `waive with recorded reason`, and
`bounce with resume prompt`, with question text bounded to 120 characters and
options to 60 characters; the bounded brief and verification output live on
the `merge.landing-decision` record. The question ranks through the shared
ordering and appears like any other open question; Mode A `@ceo` reads it on
its next `status` typed-questions iteration. No section, state, finding code,
schema version or exit changes.

## Owner hold

An active owner hold is reported as one additive evidence-level member,
`providers.evidence.ownerHold` (`source`, optional `reason`), a sibling of
`sources[]`. It is present only while active and is attached across every
providers section state without changing the state, counts, sources, reasons,
truncation, findings, or entries. Human output appends `| owner-hold` or
`| owner-hold: <reason>` to the existing providers line inside the delivered
clamp.

No section, state, evidence source, status reason, finding code, schema version,
or exit changes. An inactive hold adds no member and the output is byte-identical
to the delivered digest. The CLI and MCP status runtime compose the same reader.
The hold is resolved from `<PREFIX>_OWNER_HOLD` and the host-wide marker
`<host root>/owner-hold`, where the host root is an absolute `<PREFIX>_STATE_DIR`
when set and otherwise `<home>/<stateDirectoryName>`; there is no marker-path
override, and the hold never narrows to one product.

## Lane parks and seat switches

The lanes/parked-work sections report lane peak parks over the closed reason
set `STATUS_LANE_PARK_REASONS` = `peak-window | owner-hold | quota-exhausted |
balance-below-floor | maintenance` (GH-421, GH-557, TDR-0103). A `peak-window`
park carries its effective window end as `until`, a `quota-exhausted` park
carries its limit reset as `until`, a `maintenance` park carries its
operator-declared end as `until`, a `balance-below-floor` park carries no expiry
and no automatic resume, and an `owner-hold` park carries no expiry (a declared
classified absence). Each open episode projects the lane park fields (`reason`,
`until`, `preservation`, `providerProfile`) read verbatim from the park record
and cleared once the episode closes, and a lane with an open pause carries the
additive optional `openPause` fact (`cause`, `startedAt`, optional `until`) and
`parkedMs` parked time for every cause; the human line appends
`openPause=<cause>@<startedAt>[ until=<iso>]` and `parkedMs=<n>`, absent with
no open pause. A lane with an open seat switch is reported as switched with
its current effective seats, and every `dispatch.attempt/switched` frame is
carried under event taxonomy v3. No section, state, finding code, schema
version, or exit changes; a digest with no lane park or switch is byte-identical
to the delivered output.
