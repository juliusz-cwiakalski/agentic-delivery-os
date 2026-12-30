---
ados_distribution: redistributable
---
# `message` — the message composition family

`message` is the read-only family over the message service. One typed
`delivery.message.context.v1` context and one declarative template registry feed
one pure renderer and one validator, and the family exposes that result: preview a
message from a context file, print the effective template and the layer that won,
validate the registry, trace a landed commit to its template, and print the pull
request and landing text. Every write stays in the command that owns it.

## Help and version

```text
jaiship message --help
jaiship --version
```

## Grammar

```text
jaiship message render <operation> --context <file|-> [--channel commit|pr|squash|tag] [--json]
jaiship message show <operation> [--effective] [--layers] [--json]
jaiship message lint [--json]
jaiship message explain <sha> [--json]
jaiship message pr <ref> [--json]
jaiship message landing <ref> [--json]
```

Six verbs. Only `render` reads stdin (`--context -`); no verb prompts. The
declared flags are `--context`, `--channel`, `--layers` and `--effective`, and the
global `--json`, `--verbose` and `--pretty` are accepted; an undeclared flag is
refused. Each verb prints one machine envelope with `--json`. Without `--json` every verb
prints deterministic human text from the same data: `render` prints the whole
message, `show` prints each template line and with `--layers` each layer's
contributed diff, `lint` prints the template count and failures, `explain` prints
the sha, operation, template, context hash and trailer lines, and `pr` and
`landing` print the title and body.

## Inputs

- `<operation>` — one of the nineteen operation kinds the registry declares:
  `change.intake`, `contract.written`, `contract.classified`, `preflight.run`,
  `review.findings.raised`, `review.findings.transitioned`, `review.verdict`,
  `review.round.allowed`, `step.done`, `workflow.transition`,
  `commit.standalone`, `commit.phase`, `landing.squash`, `pr.create`,
  `blockers.published`, `blockers.answered`, `state.repair`,
  `decision.recorded` and `archive.tag`.
- `--context <file|->` — required by `render`: a JSON file holding one
  `delivery.message.context.v1`, or `-` for stdin. The context's own
  `operation.kind` must equal the `<operation>` argument.
- `--channel commit|pr|squash|tag` — optional for `render`; absent reads the
  channel the operation kind declares (`commit` for branch operations, `pr`
  for pull requests, `squash` for landings and `tag` for `archive.tag`). Any
  other value is refused.
- `--effective` — names the default resolution of `show` explicitly: the
  effective template and the layer that won.
- `--layers` — adds every declaring layer, the templates it contributes and
  each template's contributed override diff.
- `<sha>` — the landed commit `explain` reads.
- `<ref>` — the tracker work-item reference `pr` and `landing` read.

## Behaviour

| Verb | What it prints |
|---|---|
| `render` | The operation, the channel, the template id and version, the SHA-256 context hash, the subject, the body, the trailer lines and the whole message. |
| `show` | Every template the operation kind declares, with its id, channel, winning layer, declaring layers and the template body; `--layers` adds each declaring layer, the templates it contributes and their contributed override diffs. |
| `lint` | The template count and every failure: a template whose `from` path does not exist for its operation, a trailer key outside the vocabulary, a limit above the global cap, and a layer document that does not parse. A failure exits 1 with the user-validation projection. |
| `explain` | The operation, template id, template version, context hash and trailers `commit.telemetry` recorded for that commit; a commit with no record is refused rather than guessed. |
| `pr` | `{ref, surface: "pr", title, body}`: the title is the contract's delivery request title, and the body is the description, then `## Evidence` when evidence is supplied, then `## Risk and rollback` with at most three declared risk pairs, then `Closes #<n>` when the contract declares `deliveryRequest.closes` and a pull request number is resolved, `Refs #<n>` when a number is resolved otherwise, or the `Refs: <ref>` trailer when none is. When the lane records carry `seatSwitches` entries, an additive bounded `Substituted seats` block follows with at most `MESSAGE_SUBSTITUTED_SEAT_MAX = 8` entries naming the seat, the provider and model moved from and to, the cause and the duration in seconds; with no substitution the output is byte-identical to the delivered report. |
| `landing` | `{ref, surface: "landing", title, body}`: the declared squash title and the authored squash body with its bounded `Evidence:` block when evidence is supplied, its `Refs`, optional `Areas`, `Generated-by`, optional `Co-authored-by` trailers and `Closes: #<n>` only under the same declaration. When substitutions exist it carries the same additive `Substituted seats` block from `MessageDeliveryTextFacts.substitutedSeats`; `MergeContractMetadata` transmits `substitutedSeats` into the landing composition. |

A substituted-seat entry's duration is computed as
`max(0, floor(((endedAt ?? nowMs) - switchedAt) / 1000))` seconds, from the
switch's recorded instant to its end (or now while open); entry lines stay
within `MESSAGE_GLOBAL_LIMITS.trailerLineMax`. Whether substituted work needs a
second review is not decided by the message layer and no policy gate is added
(TDR-0103).

The tag channel carries `tagSubjectMax` 120 and `tagLineMax` 120 for
`archive.tag.v1` while `commit`, `pr` and `squash` keep the `subjectMax` 72
and `lineMax` 72 caps and the 100-character commit trailer limit. The tag
subject is the archive tag ref name alone (`archive/<YYYY-MM-DD>/<ref>` with
an optional `-2`/`-3` suffix), the body starts with `Archive of <changeRef>`,
and the trailers carry the eleven fields in ticket order: `Change-Ref`,
`Title`, `Branch`, `Branch-Head`, `Base`, `Squash`, `Request`, `Merged-At`,
`Change-Folder`, one `Steps: <stepId> <sha>` line per step, and `Commits`;
long values wrap onto two-space-indented continuation lines within 120.

The renderer is pure: the same context and template produce the same bytes on
every run and under every locale, because it reads no clock, filesystem, locale or
model. `render` reads the registry through the same five layers `show` and `lint`
resolve — shipped defaults, user-global, product, repository-committed and
repository-local — and a repository with no product registry skips that layer
without a warning.

## Refusals

| Code | When |
|---|---|
| `message.context.invalid` | The context file is unreadable or is not JSON, the value is not a `delivery.message.context.v1`, its operation kind differs from the argument, or `explain` finds no telemetry record for the commit. |
| `message.registry.missing` | `show` names an operation kind no template declares. |
| `message.authored.over-bound` | `pr` reads a description over the declared bound, or `landing` reads an authored squash body over the 60-line or 6,000-character bound; nothing is truncated. |
| `message.layer.invalid` | `lint` reads a layer document that does not parse. |
| `message.template.from.missing`, `message.template.trailer.unknown`, `message.template.limit.exceeded`, `message.template.channel.missing`, `message.registry.duplicate`, `message.registry.invalid` | `lint` reports a template source, trailer key, limit, channel/operation, duplicate id or channel coverage failure; each is a declared `message` kind identity with the user-validation projection. |
| `input.value.rejected` | A verb is called without its required argument or flag, or `render` is given a channel other than `commit`, `pr`, `squash` or `tag`; the refusal names `commit, pr, squash or tag`. |

A rendered message that breaks a validator rule returns its declared `message.*`
code (`message.header.invalid`, `message.scope.unknown`,
`message.subject.too-long`, `message.line.too-long`, `message.body.too-long`,
`message.refs.missing`, `message.refs.foreign`, `message.trailer.empty`,
`message.subject.path`, `message.squash.inventory`). A refusal creates no message
and writes nothing.

## What stays unchanged

The family is read-only. It appends no event, lands no commit, writes neither the
contract nor the change capsule, and never stores the context: the hash `render`
and `explain` print is the only trace. The contract stays byte-identical and the
template registry is data, so a repository override changes the rendered bytes
without a code change.

## Related

- [Message service](../../../../../spec/features/feature-commit-primitive.md) — the context, the template registry, the renderer and the validator
- [Pull request and landing text](../../../../../spec/features/feature-quality-gates-and-pr.md) — what `message pr` and `message landing` compose from the stored delivery metadata
- [Contract reference](contract.md) — the write whose message this family renders
- [Review reference](review.md), [`state`](state.md) — the round and the transaction the batch arms run
- [Man page](../../m1/man-page.md), [`entrypoint`](../../m1/commands/entrypoint.md)
