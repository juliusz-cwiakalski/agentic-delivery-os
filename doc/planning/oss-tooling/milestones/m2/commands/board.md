# board(1)

Status: Delivered (M2, GH-297); lane seat switches and park causes
`quota-exhausted`/`balance-below-floor` delivered by GH-421 (TDR-0103)

## NAME

`board` - the full M2 board: lanes, held landings, gates, owner asks, actions, and
parked work across managed repository checkouts.

## SYNOPSIS

```
<binary> board [--all] [--clone <cloneKey>] [--json]
```

## DESCRIPTION

The full board, extending the M1 single-screen view. It renders lanes, held landings, open
gates, owner asks, follow-through actions, and parked work from the same state
source as brief and status, plus the repository's own action registry, so
coordination stops re-deriving the world. The additive `HELD` section (GH-568)
sits immediately after `LANES` and carries active held-landing episodes with
`ref`, `state: held`, `headSha`, `heldSince`, `ageMs`, `budgetSeconds`, bounded
`failingChecks`, `failureClass`, and optional `wakeQuestionId` when the budget
wake question is recorded; a cleared episode leaves the section. A `LANES` row
carries the additive optional `switched` fact when the lane's newest record has
open `seatSwitches` entries (GH-421): its current effective seats derived from
those entries, absent and byte-identical when no switch is open. The `PARKED`
section population carries the closed four-reason set `peak-window`,
`owner-hold`, `quota-exhausted`, and `balance-below-floor`; a `quota-exhausted`
park carries its limit reset as `until`, and a `balance-below-floor` park
carries `until: null` with the additive token
`BOARD_BALANCE_BELOW_FLOOR_NO_RESUME = balance-below-floor-no-resume`, because
it has no automatic resume. It
reads managed
repository checkouts through the per-repository state scope and host index
delivered by M2-S11, so one board can span several repositories without mixing
their state.

`--project <key>` takes a clone identity and narrows the board to that
checkout. `--all` spans managed repositories. The default is the current
checkout. The board is a host view over clone identities; it is not
group-scoped, and no board surface enumerates groups.

The production entrypoint composes `board` unconditionally and advertises it
as the 21st prompt-required family. The six sections render from the shared
`delivery.status-facts.v1` bundle, the delivered lane/phase fold, and the
repository's own action registry, and the
repository set resolves through the delivered multi-repository state scope and
host index (M2-S11). See [../entrypoint-delta.md](../entrypoint-delta.md) for
the root delta and [../contracts.md](../contracts.md) for the contract.

## OPTIONS

| Option | Meaning |
|---|---|
| `--help` | Print this page's help from the static inventory and exit 0 |
| `--version` | Print the binary version and exit 0 |
| `--all` | Span every managed repository on the host. |
| `--clone <cloneKey>` | Narrow to one clone identity (live flag). |
| `--project <key>` | The permanent legacy alias for `--clone`; supplying both is refused through `input.value.rejected`. |
| `--product <productKey>` | Refused through `input.value.rejected`: the board is per-clone and never product-scoped. |
| `--json` | Emit the machine envelope instead of the human board. |

## OUTPUT

Text: six sections in fixed order - `LANES`, `HELD`, `GATES`, `ASKS`, `ACTIONS`, `PARKED` - each
row naming its clone identity, ref, and owner. A `HELD` row renders
`state=held head=<headSha> heldSince=<instant> age=<age> budget=<seconds>s
class=<failureClass> checks=<a,b|null>`. A `LANES` row appends
`behind=<true|false>` when the additive `behind` fact is present and nothing when
it is absent; the fact is `true` when the lane's branch does not contain the base
head its newest sync record fetched (and otherwise the local head of the lane
record's `baseRef`), and it carries no merge authority. A header states the audience,
scope, selection, repository count, and per-repository collector evidence. An
empty board or the `unbound` scope renders `observed-empty`. Each section label
carries a `+N more <section> omitted` marker when the human cap, the machine
cap, or the byte guard dropped rows.

Envelope `data` carries:

| Key | Contract |
|---|---|
| `schemaVersion` | `delivery.board.v1` |
| `audience` | The delivered audience dimension (`owner`) |
| `scope` | `repository` or `unbound` |
| `selection` | `current`, `project`, or `all` |
| `repositories[]` | The included clone identities, ascending, unique, at most 128 |
| `lanes[]` | Active lanes with ref, phase, lease holder, owner, and the additive optional `worktreePath`, `behind`, and `switched` |
| `held[]` | Active held-landing episodes with `ref`, `state: "held"`, `headSha`, `heldSince`, `ageMs`, `budgetSeconds`, `failureClass`, bounded `failingChecks`, and optional `wakeQuestionId` |
| `gates[]` | Open gates with ref, condition, SLA state, drawn default, and owner |
| `asks[]` | Owner asks with age, drawn default, and default state |
| `actions[]` | Open retro improvement actions with owner, level, age, aging state, and window count/limit |
| `parked[]` | Parked work with reason, until timestamp (null with token `balance-below-floor-no-resume` for `balance-below-floor`), and optional switched facts per lane |
| `collectors[]` | Per-repository `{ collector, outcome, repository }` evidence |
| `ownerHold` | The host-wide owner-hold fact |
| `stateSource` | `delivery.status-facts.v1`, equal to the status and brief member |
| `truncated`, `omitted`, `omittedBySection` | Drop markers and per-section counts (including `omittedBySection.held`) |

The repository-list field is `repositories[]`; the board names clone
identities throughout and never enumerates groups. The `HELD` section is capped
at 8 rows per repository (`BOARD_MAX_HELD`, human cap 4) and participates in the
payload byte-guard drop order `parked` → `asks` → `actions` → `lanes` → `held`
→ `gates`; a cleared held-landing record is not a row. A queue entry in state
`held` (an unmet dependency or scheduling hold) is not a board held-landing row.

## EXIT STATUS

| Code | Meaning |
|---|---|
| `0` | The board was produced, including empty sections and the `unbound` scope |
| `1` | The request was refused (`board.repository-unknown` or `fallback.invocation`) |
| `2` | A platform or state failure prevented reading the board (`board.state-unavailable` or a collector identity) |

## EXAMPLES

```
$ <binary> board --all
<binary> board  audience=owner  scope=repository  selection=all  repositories=2  collectors=tracker:available,lanes:available,...
LANES
delivery-a-1a2b3c4d  GH-241  state=delivering  phase=delivery  holder=principal-a
GATES
delivery-a-1a2b3c4d  GH-241:owner-review  owner-review  GH-241  age=26h  sla=escalated  default=null  waivedBy=null  owner=owner  cond=owner-review:escalated
ASKS
delivery-b-5e6f7a8b  ask-7020  ref=GH-244  age=3h  default=owner-review-first:pending  owner=owner
ACTIONS
delivery-a-1a2b3c4d  action-7  owner=agent-role:reviewer  level=window  age=15d  aging=nudged  window=window-2026-11:2/3
PARKED
delivery-a-1a2b3c4d  GH-239  reason=peak-window  until=2026-11-06T18:00:00Z  owner=null
```

```
$ <binary> board --project delivery-a-1a2b3c4d --json
{"schemaVersion":"delivery.result.v1","runId":"...","exitCode":0,"timing":{...},"data":{"schemaVersion":"delivery.board.v1","scope":"repository","selection":"project","repositories":["delivery-a-1a2b3c4d"],"lanes":[],"gates":[],"asks":[],"actions":[],"parked":[],"stateSource":"delivery.status-facts.v1","omittedBySection":{...},...}}
```

## ERRORS

| Error | Meaning | Exit |
|---|---|---|
| `board.repository-unknown` | The requested clone identity is not in the managed set | 1 |
| `board.state-unavailable` | A host index, repository state location, or required source cannot be read | 2 |
| `status.collector.<id>.unavailable` | A required collector is unavailable | 2 |
| `fallback.invocation` | A grammar violation: `--all` with `--project`/`--clone`, an unknown flag, a positional, or a value flag with no value | 1 |
| `input.value.rejected` | Supplying both `--clone` and `--project`, or any `--product` on the board | 1 |

## SEE ALSO

[contracts](../contracts.md), [multi-repository overview](../architecture.md),
[board v1](../../m1/commands/board.md), [specification](../../../../../spec/features/feature-board.md)
