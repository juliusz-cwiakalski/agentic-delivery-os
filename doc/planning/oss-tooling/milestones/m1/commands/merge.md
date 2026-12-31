# merge(1)

Status: Delivered M1-S4 (GH-225); the production composition, the dry-run
report, and the declared emittable failure set are delivered by M2-S16
(GH-293); the provider-side landing path, the mergeability refusal taxonomy,
and the not-green required-job attribution are delivered by M4-S11 (GH-349);
the change-branch resolution, the merged-request convergence read, the refusal
diagnostics contract, and the single-request mergeability source are delivered
by GH-366; the contract-derived landing title and message and their refusals are
delivered by GH-496; GH-493 delivers the definite-versus-indeterminate landing
classification, the `--reland` operation, the transaction `deliveryRequest`
identity, and the identity-ladder replay with the declared 20-entry fallback.
GH-568 adds the evaluated-head held-landing episode bounded by
`merge.held-landing-budget`, the evidence-derived CI failure class, the audited
`merge --waive ci-green` waiver with its fix-ticket listing, and the
deterministic budget wake question.
GH-565 adds the typed `landing.engine-owned` flag (default false) and the
engine-owned landing pass: with the flag off the pass records a shadow
`merge.landing-decision` record only, and with the flag on a `ready` class lands
through the transaction, a `gate` class wakes once through the owner-audience
question, and a `held` class hands off to the held-landing evaluator. The
command's flags, outputs, dry-run report, `landing-unverified` terminal state,
refusal rows and exits are unchanged.
GH-421 adds the additive bounded `Substituted seats` block to the composed
landing text when lane records carry `seatSwitches` entries, and
`MergeContractMetadata` transmits `substitutedSeats` into the landing
composition; with no substitution the output is byte-identical, and no
second-review policy gate is added (TDR-0103).
Implemented contract; scenarios SC-M1-01..04.

## NAME

`merge` - the merge transaction: gates fresh, squash, landing verified.

## SYNOPSIS

```
<binary> merge <ref> [--dry-run] [--reland] [--waive <gate-id> --waived-by <principal>] [--waive-reason <text>] [--waive-fix-ticket <ref>]
<binary> merge --help
<binary> merge --version
```

## DESCRIPTION

Resolves the change branch first: one bounded open-request list read builds the
candidate set (capped at three; a saturated page refuses
`ambiguous-open-request` even with zero matches), and each candidate's change
record is read at its own asserted head through a bounded local git read
(at most two fixed-argv invocations, 262 144 bytes, no fetch) and its `branch`
declaration compared exactly to the candidate's own source ref — the resolution
source is `declared-at-head`, and no accepted candidate refuses
`merge.branch-unresolved` with one closed reason (`declaration-missing`,
`declaration-unusable`, `declaration-disagrees`, `record-missing`,
`record-invalid`, `record-unreadable`) naming each read candidate's cause and
attempted tree path. Duplicate matching delivery requests — open or merged —
are never ranked: `merge.transaction-aborted` names each duplicate identity.
Where the open page offers nothing to resolve, one convergence attempt resolves
the delivery request identity by ladder — the newest recorded `merge.transaction`
`deliveryRequest`, then the newest gate-verification citation identity
`deliveryRequest` — and reads that request by number; a by-number read
establishes merged truth only when the request reads merged, and a genuine
by-number fault is the distinct declared provider outcome naming
`operation=github-delivery-request-detail`. With no resolved identity, or with
neither identity reading merged, the attempt reads the delivered merged-request
read at the declared 20-entry fallback page limit and decides from its additive
matched-request-identities member: exactly one identity replays at exit 0
(`replayed=true`, zero record reads and zero record-read git invocations, lands
nothing), the empty set refuses `merge.request-unresolved` with
`no-open-request` as a decidable zero, and a faulted fallback read is the
distinct declared provider outcome naming `operation=github-delivery-request-list`
— never folded into zero. The open list is never a precondition for merged
truth: the by-number read is the first merged-truth read and the delivered
merged read is only the declared fallback. The matched request's asserted
full-SHA head IS the resolved head.

The read budget per path peaks at five delivery-request provider requests: the
one open list; up to two by-number detail reads (the newest transaction identity
and the newest verification citation identity); and the fallback merged read —
its closed list at the 20-entry limit plus its own review-thread query, counted
and never suppressible. A refusal decided before the merge decision spends the
open list alone, and a run reaching the merge decision also spends the
single-request mergeability read. The path also spends at most three bounded
local record reads, one work-item read, one CI-workflow read, one check-run page
on the resolved head, one verification read, and at most one post-refusal and
one unknown-recovery re-read; no fetch, no pagination, no retry.

Then the freshness envelope: the newest recorded verification is readable, its
age is below the declared bound (default 1800 seconds, comparator `>=`, so
at-bound is stale), its head SHA equals the resolved request's asserted head
(the single-target `verify gates` record binds its `headSha` to that asserted
full-hex source head when the resolved detail carries one, and to the local
checkout head otherwise), and its gate-set identity equals the effective one. One
bounded post-verification probe re-reads
the work item, one CI-workflow read, one check-run page on the resolved head,
and the delivered single-request mergeability read — the landing decision reads
mergeability from that single request, never the list; an unknown-recovery
re-read re-reads the single request.

With fresh evidence the transaction authorizes any declared waiver, applies
the declared-gate verdicts plus the probe, resolves the request's mergeability
into one declared outcome, and lands through exactly one guarded call to the
closed `merge-delivery-request` adapter operation at the head the envelope
verified. The landing title and message are derived once per invocation from
the change contract read at the request's asserted head, before any landing
call. The order is declared: a declared `squash` pair supplies
`squash.commitTitle` and `squash.commitMessage`; otherwise a declared
`deliveryRequest` supplies `deliveryRequest.title` and
`deliveryRequest.description`; otherwise the compatibility path applies — the
request's provider-asserted title verbatim (or `merge(<ref>): squash
<sourceRef>` when the provider asserts none) and the fixed trailer `Landed by
the delivery lifecycle merge primitive.` An absent contract record is the
compatibility path. A present record that cannot be read, does not parse, or
exceeds the 256 KiB cap refuses `merge.delivery-metadata-unreadable` with
`read-failed`, `unparseable`, or `over-cap`; a provider-asserted title that
differs from a declared `deliveryRequest.title` after whitespace normalization
refuses `merge.landing-metadata-divergent` with `title-mismatch`; and a declared
`squash.commitTitle` that cannot be reduced to a conforming header refuses
`merge.landing-subject-unusable` with one of its three closed reasons. Each
refusal precedes the landing call and issues no landing call. The outcome is
recorded with the provider-asserted merge commit as its landing identity and the
landing attempt's optional additive `deliveryRequest` provider entity id,
written by every merged, landing-unverified and convergence-replay record; a
record without it stays valid.

When the change's lane records carry `seatSwitches` entries, the composed
landing message includes an additive bounded `Substituted seats` block (at most
`MESSAGE_SUBSTITUTED_SEAT_MAX = 8` entries naming each seat, the provider and
model moved from and to, the cause and the duration in seconds). A change with
no substitutions composes byte-identically to the delivered landing text, and
whether substituted work needs a second review remains the coordinator's call
with no policy gate (TDR-0103).

A `ci-green` waiver (`--waive ci-green`) is accepted only for a classified
non-own failure class (`systemic`, `flaky`, or `infrastructure`) with a
resolvable principal (`--waived-by`), a non-empty `--waive-reason`, and a
canonical fix-ticket reference (`--waive-fix-ticket`). Class `own` and the
`unavailable-own` fallback are refused for every principal on the delivered
`merge.waiver-unauthorized` row with reason token `own-failure-class`; missing
or empty reason is `reason-required`, missing or blank fix ticket is
`fix-ticket-required`, and an adapter that cannot write the fix-ticket listing
comment refuses `fix-ticket-listing-unsupported` before recording. On success
the fix ticket receives one bounded listing comment before the waiver record
(`delivery.merge.waiver.v1`, with additive `checks`, `failureClass`, and
`fixTicket` fields) is appended. A dry-run merge computes and reports the
classification and authorization but writes no listing and no waiver record.

When the merge reads a recorded `ci-green` gate-verification failure at the
request head, the pure held-landing evaluator pass runs once for that evaluated head
and may record a held landing bounded by `merge.held-landing-budget` (default
`1800` seconds, `>=` at-bound, non-finite or negative refused
`config.value.invalid`) and append the one budget wake question; the held
landing state surfaces on the board and in `lanes show`.

A recorded `merged` transaction replays `result=merged` at exit 0 with the same
identity, no landing call, and no duplicate record. A recorded
`landing-unverified` is terminal until provider truth: a run without `--reland`
refuses without a landing call, the convergence replay reports `merged` with no
second landing once the provider asserts merged, and `merge <ref> --reland`
proceeds past the record exactly once through the unchanged freshness envelope,
probe and gate evaluation, landing at most once; `--reland` with no recorded
transaction refuses `merge.transaction-aborted` with detail
`no-landing-unverified` and performs no landing or mutation. A clean
pre-mutation abort never mutates
and reports non-retryable `merge.transaction-aborted`, whose remediation names
the aborted pre-mutation condition and promises no convergence; a fired landing
whose provider truth was not observed refuses `merge.landing-unverified` with
consequence `unknown`.

The engine-owned landing pass runs from the delivered write-capable command
paths and the resident-daemon landing duty; after a merge invocation it is a
non-gating hook. With `landing.engine-owned` false (default false) it records a
shadow `merge.landing-decision` record only; with the flag true it classifies a
change at `pr` as `ready`, `gate` or `held` and lands only `ready` through the
merge transaction. A `gate` or `held` class is never passed to the landing
call. The merge command reads no landing class of its own, adds no flag, and
keeps its `--dry-run` report and its `merge.landing-unverified` terminal state
unchanged.

The refusal decision is total over the observed mergeability plus absence. A
conflicting request refuses `merge.sync-required` with reason `dirty` and issues
no landing call. A `not-mergeable` request is offered to the provider once, and
a parsed 4xx refusal is classified by one bounded re-read: a checks posture over
the effective gate set's declared `required-ci-job` entries yields
the effective required-job row, and any other reading — including one whose only
non-green job the gate set does not declare — yields `merge.sync-required`
with reason `behind-unconfirmed`; a definite 4xx refusal appends no transaction;
a 401 or 403 keeps `provider.auth.rejected`. Every indeterminate landing — no
status, a timeout, a 5xx, an unparsable body, a 2xx without merged truth, or a
failed already-merged read-back — records exactly one `landing-unverified`
transaction. An unknown or absent mergeability gets exactly
one exact-head re-read; a still-unknown answer refuses
`merge.mergeability-unknown`. No path performs an internal rebase or mutates the
verified head; `merge.rebase-conflict` stays declared and is reachable from no
command path.

`landing=sha-on-base` reports `yes` or `no` only when a local containment read
answers for the provider's merge commit, and `unknown` otherwise — which is the
normal production answer after a provider landing, because the merge does not
fetch.

The effective gate set is configuration data (`merge.gates`, versioned, with
every built-in retained; the shipped default makes `ci-green` merge-applicable,
so the evaluated merge projection is two entries — `ci-green` and
`tracker-freshness` — and the merged report renders that projection, never the
record's battery list). The required-check set derives once per invocation:
every merge-applicable `required-ci-job` entry contributes `job ?? id` and the
CI gate contributes the repository-declared expected job set read through the
same delivered read the battery uses, validated by the exported
`expectedSetValid` rule; declaring `ci-green` on the `battery` surface is the
reviewed check-gate opt-out, and the check gate gains no waivability. The
freshness bound is `merge.gate-freshness`. Owner gate classification is
policy-as-data and overrides are recorded waivers. The base is the request's
declared target (default `main-tools`); the change branch and the resolved head
come from the resolution — neither is a flag, and no ambient checkout branch or
head is read. An explicit coordinator action: the daemon can prepare and queue
but never fire a merge.

### Refusals

Every merge refusal renders dedicated `command=merge`, `ref=<ref>` (always the
invocation's ref), and `operation=<token>` fields beside its code;
`operation` draws from the closed nine-token vocabulary
(`github-work-item`, `github-check-runs`, `github-delivery-request-list`,
`github-delivery-request-detail`, `github-merge-delivery-request`,
`repository-ci-workflow`, `delivery-registry`, `local-change-record-read`,
`local-git-object-read`) or `-` when the refusal names no operation, validated
at the rendering site. `merge.state-unverified` (exit 2) names the exact prior
command and target in its remediation: produce the verification with
`verify gates <ref>` for the same work item, then re-run. Every landing fault
reports exactly one of four closed declared identities —
`config.credential.missing` (naming the credential reference and environment
variable), `provider.auth.rejected`, `provider.outage`, or
`merge.landing-unverified` — with `operation=github-merge-delivery-request`,
never the abort row and never a raw port code.

## OPTIONS

| Option | Meaning |
|---|---|
| `<ref>` | Change reference in the declared work-item-ref grammar (`^[A-Za-z][A-Za-z0-9]*-[0-9]+$`, the shared `QUEUE_REF_PATTERN`). A shape outside it refuses `input.value.rejected` at exit 1 before any read, and a digit-bearing prefix (`ABC2-12`) resolves to its work item. |
| `--dry-run` | Evaluate the merge-applicable gate set, append one gate-verification record, and print the verdict: no waiver record, no transaction record, no git mutation, and never `result=merged` or `squash=`. A failing gate refuses `merge.gate.<gate-id>.failed` at exit 1. |
| `--reland` | Proceed past a recorded `landing-unverified` exactly once: run the unchanged freshness envelope, probe and gate evaluation and land at most once. A recorded `merged` transaction replays with no landing; a recorded `landing-unverified` proceeds; with no recorded transaction it refuses `merge.transaction-aborted` with detail `no-landing-unverified` and performs no landing or mutation. |
| `--waive <gate-id>` | Declare one override naming the gate. For an owner-gate override, paired with `--waived-by`: one flag without the other, or an empty value, refuses `input.value.rejected` at exit 1 before any read. `--waive ci-green` is the gate-class waiver for a non-own CI failure; its missing or blank principal, empty reason and missing fix ticket reach authorization and refuse `merge.waiver-unauthorized`. |
| `--waived-by <principal>` | The declared authorizer. A never-merge gate authorizes only the provider-resolved owner principal; an unresolvable principal never authorizes. A `ci-green` waiver accepts any resolvable principal for a non-own class and refuses class `own` for every principal; a missing or blank principal refuses `merge.waiver-unauthorized` with `unresolvable-principal`. |
| `--waive-reason <text>` | Optional rationale for an owner-gate override, truncated to 280 characters; required and non-empty for a `ci-green` waiver (`reason-required`). |
| `--waive-fix-ticket <ref>` | The canonical work-item reference of the fix ticket that tracks a waived non-own CI failure. Required for `--waive ci-green` (`fix-ticket-required`); the fix ticket receives one bounded listing comment before the waiver is recorded (`fix-ticket-listing-unsupported` when the adapter cannot write a comment). A dry run writes no listing comment and no waiver record. |
| `--json` | Global flag: emit the machine envelope instead of the human report. |
| `--verbose` | Global flag: add diagnostic detail to human output. |
| `--pretty` | Global flag: indent machine output. |
| `--help`, `--version` | Print command or self-description help and exit without reading state, git, configuration, or the network. |

An authorized declaration is appended before any landing mutation and persists
regardless of the final verdict. An unauthorized declaration refuses
`merge.waiver-unauthorized` and records no waiver; for a `ci-green` waiver the
row carries one of the four additive reason tokens `own-failure-class`,
`reason-required`, `fix-ticket-required`, or `fix-ticket-listing-unsupported`,
and the recorded waiver persists the additive `checks`, `failureClass`, and
`fixTicket` fields. A dry run reports each declaration's authorization verdict
and never appends a waiver record or writes the fix-ticket listing comment.

## OUTPUT

Text: the bounded merged summary opens with the identity line
`<binary> merge <ref>  merged`, then `result=merged`, `change=`,
`squash=`, `landing=sha-on-base:<yes|no|unknown> request-state=<state>`,
`refresh=attempts=<n> outcome=<outcome>`, `waivers=`, `post-landing=`, and
`gates=<passed>/<total> passed` (`gates-omitted=+N` when the record list was
clamped), followed by one `gate <id> <verdict> reason=<reason>` line per
recorded gate. The dry-run summary carries `result=verified`, `head=`,
`gates=`, one `waiver=<gate-id>:<authorized|unauthorized>` line per declared
override, and the gate lines. Both summaries are bounded to 24 lines and 4096
UTF-8 bytes.

A refusal writes no report to stdout: the identity line and the rendered
condition with inline evidence go to stderr (`<binary>:
<error-code>`, then `summary: result=refused; condition=<code>` and the
evidence lines).

Envelope `data` of a merged transaction: `result` (`merged`), `changeRef`,
`squashSha`, `replayed`, `landing` (`shaOnBase` as `boolean | "unknown"`, `requestState`), `refresh`
(`attempts`, `outcome`), `waiverRefs[]`, `postLanding[]` (`id`, `status`),
`gates[]` (`id`, `verdict` in `pass`/`fail`/`unknown`, `reason`, `citation`),
and `gatesOmitted`.

Envelope `data` of a dry run: `result` (`verified`), `changeRef`, `headSha`,
`gates[]`, `gatesOmitted`, and `authorizations[]` (`gateId`, `authorizer`,
`authorized`, plus `gateClass` when authorized or `reason` when not). The
envelope itself is `schemaVersion` `delivery.result.v1`, `runId`, `exitCode`,
`timing.totalMs`, and either `data` or `error`.

## EXIT STATUS

| Code | Meaning |
|---|---|
| `0` | The provider-asserted landing was recorded, a recorded landing replayed, or the dry-run verdict was produced |
| `1` | Refused: a named gate, freshness, waiver, owner-gate, sync-required (dirty or behind-unconfirmed), a clean pre-mutation abort (including `--reland` with no recorded landing-unverified), a grammar or configuration refusal, an absent request or work item, or a rejected credential |
| `2` | A platform or state failure: non-consumable gate-verification state, an unverified landing, an undecided mergeability, or an unreachable provider |

## EXAMPLES

Clean landing:

```
$ <binary> merge GH-301 --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "r_01J8ZN2Q9E",
  "exitCode": 0,
  "timing": { "totalMs": 8412 },
  "data": {
    "result": "merged",
    "changeRef": "GH-301",
    "squashSha": "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
    "replayed": false,
    "landing": { "shaOnBase": "unknown", "requestState": "merged" },
    "refresh": { "attempts": 0, "outcome": "not-attempted" },
    "waiverRefs": [],
    "postLanding": [
      { "id": "branch-deletion", "status": "ok" },
      { "id": "closeout-ready", "status": "ok" }
    ],
    "gates": [
      { "id": "lifecycle-finalization", "verdict": "pass", "reason": "lifecycle-complete", "citation": { "...": "..." } },
      { "id": "ci-green", "verdict": "pass", "reason": "ci-green", "citation": { "...": "..." } }
    ],
    "gatesOmitted": 0
  }
}
```

`squashSha` is the provider's merge commit. `shaOnBase` is `"unknown"` here
because the checkout holds no object for that identity; a `yes`/`no` answer
requires a local containment read that can resolve it.

Dry run that lands nothing:

```
$ <binary> merge GH-301 --dry-run
<binary> merge GH-301  verified (dry-run)
result=verified
change=GH-301
head=9f21c0e
gates=1/1 passed
gate tracker-freshness pass reason=owner-gate-absent
```

Refusal with inline evidence (SC-M1-02):

```
$ <binary> merge GH-302
<binary>: merge.gate.ci-green.failed
summary: result=refused; condition=merge.gate.ci-green.failed
gate=ci-green
new-red-jobs=ts-tests
attribution=probe
remediation=Resolve the named merge-applicable gate evidence and re-run `verify gates`, then retry the merge.
```

A request that must be synced before it can land:

```
$ <binary> merge GH-303
<binary>: merge.sync-required
summary: result=refused; condition=merge.sync-required
recorded-sha=9f21c0e current-sha=9f21c0e
request-state=conflicting
evidence=dirty
remediation=Update the delivery branch onto the base by the normal path, re-run `verify gates`, then retry the merge; a refusal that persists after the sync means the protection rule is the cause.
```

(A refusal is exit 1; the condition, the named gate or reason, and the evidence
ride in `error.summary` on the envelope and on stderr in human mode. A
required-job finding also names its attribution: `recorded` when the persisted
verdict already reported the job not green, `probe` when the probe observed it.)

## ERRORS

Every emitted failure carries the `domainKind` its resolved error-table row
declares, and its exit is that row's declared projection class, so a code
whose projection moves takes its exit with it. The envelope `error` object
carries the resolved row's `code`, `category`, `retryable`, `consequence`, and
`remediationHint`, plus the rendered `summary` with the inline evidence.

| Error | Category | Retryable | Consequence | Projection | Exit |
|---|---|---|---|---|---|
| `merge.gate.<gate-id>.failed` | user | no | not_landed | user-validation | 1 |
| `merge.gates-stale` | user | no | not_landed | user-validation | 1 |
| `merge.waiver-unauthorized` | user | no | not_landed | user-validation | 1 |
| `merge.owner-gate-override-without-waiver` | user | no | not_landed | user-validation | 1 |
| `merge.rebase-conflict` | user | no | not_landed | user-validation | 1 |
| `merge.sync-required` | user | no | not_landed | user-validation | 1 |
| `merge.transaction-aborted` | user | no | not_landed | user-validation | 1 |
| `merge.branch-unresolved` | user | no | not_landed | user-validation | 1 |
| `merge.request-unresolved` | user | no | not_landed | user-validation | 1 |
| `merge.work-item-unresolved` | user | no | not_landed | user-validation | 1 |
| `merge.landing-subject-unusable` | user | no | not_landed | user-validation | 1 |
| `merge.landing-metadata-divergent` | user | no | not_landed | user-validation | 1 |
| `merge.delivery-metadata-unreadable` | user | no | not_landed | user-validation | 1 |
| `merge.state-unverified` | platform | no | not_landed | platform-provider | 2 |
| `merge.landing-unverified` | platform | no | unknown | platform-provider | 2 |
| `merge.mergeability-unknown` | platform | yes | not_landed | platform-provider | 2 |

`merge.gate.<gate-id>.failed` is the one declared open-slot family
(`merge.gate.` plus the gate id plus `.failed`) and names the gate whose
evidence did not pass; a not-green required-job finding on that family carries
the `recorded` or `probe` attribution. `merge.gates-stale` covers an aged,
head-mismatched, or gate-set-mismatched record and a head that moved before the
landing; its evidence carries the age, the bound, the SHAs, the set delta, and
any probe observation. `merge.sync-required` carries the closed reason pair
`dirty` \| `behind-unconfirmed` and instructs a sync-and-re-verify rather than an
internal rebase. `merge.waiver-unauthorized` covers both an owner-gate override whose authorizer
is not authorized and a `ci-green` waiver refused for `own-failure-class`,
`reason-required`, `fix-ticket-required`, or `fix-ticket-listing-unsupported`;
the row's identity, projection and exit are unchanged and no new error row is
added. `merge.mergeability-unknown` reports that the provider has not
decided after one exact-head re-read and is retryable. `merge.owner-gate-override-without-waiver`
names the gate and the declared override path. `merge.rebase-conflict` stays
declared and reserved: no delivered command path emits it, and no force variant
exists. `merge.branch-unresolved` reports the change branch that could not be
resolved from the change record at the request head and carries one closed
reason (`declaration-missing`, `declaration-unusable`, `declaration-disagrees`,
`record-missing`, `record-invalid`, `record-unreadable`), chosen by the declared
precedence, naming the candidate, the record path at its head, and the reason.
`merge.request-unresolved` reports that no single open delivery request could be
resolved and carries one closed reason (`no-open-request`,
`ambiguous-open-request`, `head-unresolved`), naming the change ref and the
observed open and candidate counts. `merge.work-item-unresolved` reports the
tracker work item that could not be resolved, naming the work item and the read
operation that failed. All three refuse at exit 1.
`merge.landing-subject-unusable` reports a landing subject — a declared
`squash.commitTitle` or the compatibility path's provider-asserted title — that
cannot be reduced to a conforming header and carries one closed reason
(`prefix-over-budget`, `description-unfittable`, `residual-non-conforming`).
`merge.landing-metadata-divergent` reports a provider-asserted title that
differs from the contract's declared `deliveryRequest.title` after whitespace
normalization and carries the closed reason `title-mismatch`.
`merge.delivery-metadata-unreadable` reports a present contract record that
cannot be read, does not parse as a contract, or exceeds the cap and carries one
closed reason (`read-failed`, `unparseable`, `over-cap`).
`merge.transaction-aborted` is non-retryable and reaches exactly its
act-requiring causes — a waiver-append failure, a declared landing gap, a
duplicate matching delivery request (open or merged, named by each duplicate
identity), and `--reland` with no recorded transaction (detail
`no-landing-unverified`) — and its remediation names the aborted pre-mutation
condition and promises no convergence; a refused landing never reaches it, and a
non-resolving request, work item, or branch never reaches it.

The composition's emittable set is published as
`MERGE_COMPOSITION_EMITTABLE_CODES`, exhaustive over its refusal branches and
a declaration only: it adds no row, kind, or exit. On the read path it
surfaces these reusable identities:

| Error | Category | Retryable | Consequence | Projection | Exit |
|---|---|---|---|---|---|
| `input.value.rejected` | user | no | not_landed | user-validation | 1 |
| `config.credential.missing` | user | no | not_landed | user-validation | 1 |
| `config.file.malformed` | user | no | not_landed | user-validation | 1 |
| `config.value.invalid` | user | no | not_landed | user-validation | 1 |
| `config.key.unknown` | user | no | not_landed | user-validation | 1 |
| `config.reset.invalid` | user | no | not_landed | user-validation | 1 |
| `config.interpolation.rejected` | user | no | not_landed | user-validation | 1 |
| `config.secret.forbidden` | user | no | not_landed | user-validation | 1 |
| `config.path.forbidden` | user | no | not_landed | user-validation | 1 |
| `provider.auth.rejected` | user | no | not_landed | user-validation | 1 |
| `provider.outage` | transient | yes | not_landed | platform-provider | 2 |

The configuration document is resolved before the transaction reads anything:
an unreadable document forwards its own classified code
(`config.file.malformed`, `config.value.invalid`, `config.key.unknown`,
`config.reset.invalid`, `config.interpolation.rejected`,
`config.secret.forbidden`, `config.path.forbidden`) instead of resolving empty
values, and an invalid `merge.gates`, `merge.gate-freshness`, or
`merge.held-landing-budget` value is `config.value.invalid`.

A missing credential is `config.credential.missing` at exit 1: it is a `config`
refusal with its declared `user-validation` projection, and `fallback.internal`
at exit 2 is never a valid outcome for it. A provider read fault is expressed
through its declared identity: a rejected credential is
`provider.auth.rejected` at exit 1, an unreachable or malformed provider answer
is `provider.outage` at exit 2 (`provider.payload.invalid` classifies as
`provider.auth.rejected` on HTTP 401 or 403 and as `provider.outage`
otherwise, and any other read fault is `provider.outage`). A request or work
item that does not resolve never aborts: a non-resolving open request refuses
`merge.request-unresolved` at exit 1 with reason `no-open-request`,
`ambiguous-open-request`, or `head-unresolved`; a non-resolving work item
refuses `merge.work-item-unresolved` at exit 1; a change branch that does not
resolve from the change record at the request head refuses
`merge.branch-unresolved` at exit 1 with one of its six closed reasons.
`merge.transaction-aborted` is reserved for its act-requiring causes —
the waiver-append failure, the declared landing gap, a duplicate matching
delivery request (open or merged), and `--reland` with no recorded transaction
(detail `no-landing-unverified`) — and no reference-resolution outcome reaches it.

## SEE ALSO

[verify-gates.md](verify-gates.md), [verify-deploy.md](verify-deploy.md),
[closeout.md](closeout.md)

## HELP

`<binary> merge --help` prints usage, options, at least one example, exit codes,
and a see-also pointer. Root `<binary> --help` and `<binary> --version` are
self-description only: zero state, network, git, or configuration reads and
zero writes. The executable is a non-installed Bun bin; see the
[man page](../man-page.md).
