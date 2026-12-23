---
ados_distribution: redistributable
---
# `review` — the finding life cycle and the earned round

`review` records what a reader found, how it was addressed, whether a further
round is earned and what the round decided. A finding is one `review.finding`
event over `RFIND-<nn>`; the tool allocates the identifier in the change's event
log, and its status is the fold over those events. Nothing is edited in place and
nothing is interactive.

## Help and version

```text
jaiship review --help
jaiship --version
```

## Grammar

```text
jaiship review finding add <ref> --category <category> --raised-by <role> --summary <text>
    [--materiality <materiality>] [--round <n>] [--non-material-reason <text>]
    [--path <path>] [--line <n>] [--cites <list>] [--ticket <locator>]
    [--checkable-by <lint|reader>]
jaiship review finding resolve <ref> <RFIND-nn> --by <role> (--step <PH-nn-Snn> | --note <text>)
jaiship review finding accept <ref> <RFIND-nn> --by <pm|ceo> --reason <text> --expires <YYYY-MM-DD>
jaiship review finding withdraw <ref> <RFIND-nn> --by <role>
jaiship review finding list <ref>
jaiship review round-start <ref> --round <n> [--role <role>]
jaiship review launch-refused <ref> --round <n> --provider <name> --failure-class <quota|availability> [--wait-seconds <n>]
jaiship review rounds allowed <ref> --reader <pre-code-reader|reviewer> --round <n> [--allow --reason <text>] [--goal-changed]
jaiship review verdict <ref> --reader <pre-code-reader|reviewer> --round <n> --verdict <pass|fail>
```

The `round-start` and `launch-refused` flags are `--round <n>`, `--role <role>`
(the role the round runs as; defaults to `reviewer`), `--provider <name>` (the
provider whose role launch was refused), `--failure-class <quota|availability>`
(the observed launch refusal class) and `--wait-seconds <n>` (how long to park
the provider before the next resolution, a positive integer).

The global `--json`, `--verbose` and `--pretty` flags are accepted. No verb reads
stdin and none prompts.

## The five statuses

| Status | From | Who | What it means |
|---|---|---|---|
| `raised` | the finding's first event | a reader, the coder, the lint or the preflight | the finding exists |
| `resolved` | `raised` | the fixer, with the step or a note | a claim that the fix addresses it |
| `closed` | `resolved` | the next `review verdict` | the fix is confirmed |
| `withdrawn` | `raised` | whoever raised it | the finding no longer stands |
| `accepted` | `raised` | the PM; a material finding only the CEO | the change ships with it, by a reason and an expiry |

Any other transition is refused with `change.schema.invalid` and nothing is
appended.

## The ten categories and the route

`design`, `contract`, `security`, `data`, `code`, `coverage`, `fact`,
`environment`, `format`, `process`. The route follows the category: code,
coverage, security, data and environment return to the coder; design, contract
and fact return to the contract author through the PM; process and format return
to the PM as a typed command or an open item.

## The materiality rule

A reader records `material`, `useful` or `cosmetic`. A non-material finding in
`design`, `contract`, `security` or `data` carries `--non-material-reason`: what
would have to be true for it to be material. A mechanical finding (the lint or
the preflight) carries no materiality and no round, and it never earns one.

## Escalation and the process finding

Escalation is a projection of the category and the materiality, and of nothing
else; the summary is never read for it, so a severity word alone names no
escalation.

| A `material` finding in | Names the flag | Declared with |
|---|---|---|
| `design`, `contract` | `contract` | `contract classify <ref> --confirm contract --role pm` |
| `security` | `security` | `contract classify <ref> --confirm security --role owner` |
| `data` | `data` | `contract classify <ref> --confirm data --role owner` |

The `review finding add` answer carries the flag, the add-ons that flag owes and
that classify command in `escalation`, with the command as `nextCommand`. The
declaring role is the owner's for the four owner-only flags, because an
owner-only flag is declared by the owner's answer to a gate.

A `material` `code` finding that names a path the surface map assigns to a flag
the contract does not carry is a misclassification, not a code defect: the
answer carries a `process` finding that names the missed surface, the flag it
earns and the classify command, in `processFinding`. A `useful` or `cosmetic`
finding, and a `material` finding in `code`, `coverage`, `fact`, `environment`,
`format` or `process`, names none. Both are reported by the read, never written.

## Rounds are earned

A round is earned only by a material finding in the round before. The ceiling is
2 for the pre-code reader and 1 for the reviewer on an ordinary change, and 3 for
either reader on a large change (three phases or two flags); a large change's
third round also needs the goal or a decision to have changed (`--goal-changed`).
`review rounds allowed --allow --reason <text>` records the PM's or the CEO's
ceiling raise for one change. A reader requests the answer before any round after
the first, so no round starts on an assumption; the answer carries its refusal in
its reason and the request that asks again.

## Round start and reviewer seat resolution

`jaiship review round-start <ref> --round <n> [--role <role>]` resolves the
reviewer seat at round start through the delivered preference chain and the
recorded-unavailability probe before the PM delegates `@reviewer`. `--role`
defaults to `reviewer` and records the actual role the round runs as. The
resolution is pure local policy: the first eligible profile wins, a
recorded-unavailable reviewer seat is taken from the first valid later profile
in chain order, and no live quota fetch, watch transport call, credential read
or state write occurs.

The answer carries the resolved seat record and the resolved model the PM
passes to the reviewer subagent launch, writes and commits the change-local
round-start receipt `code-review/round-start-<n>.yaml` carrying the
`review_seat` mapping, and names the receipt path and next verdict command. The
`review_seat` mapping has exact keys `seat`, `role`, `provider`, `model`,
`profile`, `substituted` and optional `replacedSeat` (`{profile, seat,
provider, model}`): `profile` is the supplying profile whose seat supplied the
resolved model, `substituted` is true when a later profile supplied the seat or
the role is not `reviewer`, and `replacedSeat` is present when substituted
carrying the selected base profile's reviewer seat identity.

When no later profile supplies a recorded-available seat, the command refuses
`provider.profile.unavailable` at exit `2` naming the seat and the provider,
writes no round-start receipt and invokes no launch or record port. The lane
then waits and no other role or general-purpose agent is launched as reviewer.

## Launch refusal recording

`jaiship review launch-refused <ref> --round <n> --provider <name>
--failure-class <quota|availability> [--wait-seconds <n>]` classifies a reported
quota or availability role-launch refusal as one active provider park over the
existing closed causes (`quota-exhausted` for `quota` and `provider-outage` for
`availability`) and the bounded existing `PARK_EVIDENCE_FIELDS` (`providerName`,
`conditionKinds`, `waitSeconds`, `failureClass`). `--wait-seconds` is a positive
integer and defaults to the delivered provider-quota park default. The park is
persisted through the state fence so the next `review round-start` reads
recorded unavailability and substitutes from the first valid later profile. No
new park cause, evidence field, state record kind or live quota, watch or
credential call is added.

## Round records and substituted reporting

`jaiship review verdict <ref> --reader <pre-code-reader|reviewer> --round <n>
--verdict <pass|fail>` reads the change-local round-start receipt when one
exists, merges its additive optional `review_seat` mapping into the round
artifact `code-review/review-iter-<n>.yaml` preserving existing keys, and
commits the artifact with its `review.verdict` event. The verdict output adds a
seat line naming role, seat, provider, model, profile, substituted and
replacedSeat, and reports `reviewSeatClassification` with the substituted,
independent and nonIndependent flags. Legacy review records without a receipt
or block read and render unchanged; `review.verdict` payload keys, event
identity, capsule schema and finding lifecycle stay unchanged. The round-start
receipt is a plain change-local file, not a capsule event or a state record.

A round whose recorded role or seat is not the reviewer seat is a
non-independent substitution; a reviewer-seat substitution from a later profile
is substituted and still independent. `verify change`, `closeout`, `status` and
`brief change` report substituted and non-independent rounds additively, naming
the role/seat that ran, the supplying profile and the `replacedSeat` identity,
while legacy changes without seat records are unchanged.

## Mutation

The reviewer requests a mutation rather than editing a file to simulate a fault:

```text
jaiship obligation mutate <ref> --id PROOF-<nn> [--fault-set <name>] --role reviewer
```

The command copies the tree, applies the declared fault set inside the copy, runs
the obligation under the command policy and records one host-local result. A
survived mutation is a `coverage` finding; a killed one is evidence for the
obligation. The source tree, the contract and the capsule stay unchanged, and the
role is `reviewer` — every other role is refused ([`obligation`](obligation.md)).

## The definition of done

`review finding list` carries the definition of done view: a finding is settled
only when it is `closed`, `withdrawn` or `accepted`. Any other status is open and
the definition of done is not met.

## What lands

Every verb that writes is gating: a refused append is the command's refusal, the
capsule bytes are restored, and one commit records the event log. A round
decision rides the delivered `review.verdict` kind; no wire kind is added.

## Time

The tool stamps every event from its injected clock in UTC RFC 3339 with
millisecond precision. No field of a finding or a handover carries an
agent-typed date or time; an acceptance's `expires` is a date the PM or the CEO
sets, and it is the only date a person supplies.

## Related

- [Change lifecycle](../../../../../guides/change-lifecycle.md)
- [Finding Life Cycle](../../../../../spec/features/feature-finding-lifecycle.md)
- [`workflow`](workflow.md), [`obligation`](obligation.md)
