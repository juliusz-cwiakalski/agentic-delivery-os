---
ados_distribution: internal
id: SPEC-MERGE-VERIFY-DEPLOY
status: Current
created: 2026-11-06
last_updated: 2026-12-26
owners: ["engineering"]
service: delivery-os
summary: "The merge transaction and verify-deploy engine: the config-declared versioned gate registry shared by verify gates and merge, the fenced EVT-1 gate-verification record and the freshness envelope that accepts records from both producers — the verify-gates battery projection and the merge dry-run merge-applicable projection — under total equality of the full-declared-sequence gate-set identity, the post-verification tracker and CI probe extended to every not-green declared required job with its recorded-or-probe attribution, owner-gate classification as merge authority, recorded authorized waivers, the one composed provider-side squash landing whose title and message are derived from the change contract at the asserted head (squash, else deliveryRequest, else the compatibility path), with the divergent-title and unreadable-record refusals, an evaluated, normalized, or refused landing subject under the repository commitlint contract, and an exact-head guard, the total mergeability refusal taxonomy and its closed sync-required reason pair, the retained local landing and refresh capabilities with no composed caller, the post-landing branch-deletion deferral to closeout while a linked worktree holds the branch, the recorded landing identity's provider provenance and the truthful `shaOnBase` third state, the verify deploy trace verdict taxonomy, the recorded merge commit that anchors closeout's merged-diff sweep, the credential-condition refusal's name-shaped evidence (the declared reference, the resolved source identity, and the classified source/reason/remedy projection — never material), the merged-in base a synced lane carries with `merge.sync-required` as the run-time backstop for a base that moved after the fetch, the CI-only `verify gates <ref> --head <sha>` head read that appends no verification record so it never feeds the freshness envelope, the landed-ref release of a standing `peak-window` park after a `merged` outcome (leaving an `owner-hold` or `liveness-stall` park byte-unchanged), the post-landing archive tag step (archive/<YYYY-MM-DD>/<changeRef> naming with -2/-3 suffix only on an exact existing name, never moving a tag, landing-actor tagger, read-back verification), the archive.tag.v1 tag-channel message with tagSubjectMax/tagLineMax 120, archive.enabled/archive.sign configuration with disabled-layer reporting and fail-closed signing, branch-commit secret scanning with an owner blocker and the branch kept on refusal, the delivery.capsule.event.v5 archive.created event, the archive retry/backfill CLI recovery family, and the archive/** consumer exclusion, and the merge.* / verify.deploy.* error identities."
links:
  related_changes: ["GH-225", "GH-237", "GH-240", "GH-242", "GH-300", "GH-293", "GH-338", "GH-349", "GH-366", "GH-388", "GH-394", "GH-404", "GH-412", "GH-445", "GH-436", "GH-495", "GH-496", "GH-493", "GH-520", "GH-541", "GH-568", "GH-565", "GH-659", "GH-421"]
  related_decisions: ["ADR-0003", "ADR-0004", "ADR-0014", "PDR-0003", "TDR-0031", "TDR-0033", "ADR-0012", "TDR-0094", "TDR-0103"]
  contracts:
    - "packages/core/src/contracts/merge.ts"
    - "packages/core/src/contracts/verify-deploy.ts"
---

# Feature: Merge and Verify Deploy

## Overview

`merge <ref>` turns landing into one verified transaction. `verify deploy <ref>`
turns deploy confidence into a job-trace read. The gate registry is
config-declared versioned data shared by `verify gates` and `merge`, so a
repository adds gates without a code change while the five shipped built-in gate
ids stay reserved, mandatory, and byte-identical by default.

The merge transaction consumes the newest gate-verification record, enforces the
freshness envelope, performs one bounded post-verification probe, verifies any
waiver override against the gate class's declared policy, resolves the request's
mergeability into one declared outcome, lands through exactly one provider-side
call at the head the envelope verified, records the provider's own merged truth,
and records the outcome. No daemon path fires a merge, no branch mutates the head
it verified, and no force operation exists in the mutation vocabulary.

The production composition supplies the transaction's reads for real: the
bounded open-request list read, the bounded local change-record reads at
candidate heads, the tracker work-item read, the CI-workflow read, the check-run
page on the resolved head, and the delivered single-request mergeability read
run through the delivered provider adapters, git seam, and credential seam, and
the composition resolves its inputs from declared sources only — configuration
from the resolved document's typed `merge` branch, the change branch from the
change record read at the delivery request's asserted head (the resolved head is
the request's asserted head), the base reference from the declared integration
base, and the **owner principal** from the provider-resolved repository owner:
the owner component of the checkout's normalized `host/owner/name` identity,
resolved through the delivered identity policy with no new configuration key.
The declared `merge` configuration keys are `gate-freshness`, `gates`,
`deploy-expectations`, and `held-landing-budget`.

The configuration document is resolved once per invocation, before the
transaction reads anything. An absent document keeps the delivered defaults; a
document that cannot be read or resolved is refused by its own classified
identity instead of being replaced by an empty map — a malformed document is
`config.file.malformed`, and an invalid `merge` value (a refused `merge.gates`
set, or a `gate-freshness` or `held-landing-budget` that is not a finite
non-negative number) is `config.value.invalid`. Each is a declared `config` row at its declared
projection (exit `1`), reached before any provider read and before any
verification or transaction append, and never the contained `fallback.internal`.

`merge` is the lifecycle merge path. The coordinator verifies finalization with
`verify change` and `workflow status`, then runs `merge <ref>` for each ready item;
the platform merge command (`gh pr merge`, `glab mr merge`) is not the primary
path, and `@pr-manager` never merges.

## One landing mechanism

`merge` composes exactly one landing mechanism: the closed
`merge-delivery-request` adapter operation, through the transaction's landing
port. The call carries the request identity, the squash strategy, the verified
head as the expected head, the crafted title, and the crafted message; it is
issued at most once per invocation, never re-issued after a failure, and carries
no force, bypass, auto-merge, queue, or landing-retry variant — those are absent
from the type rather than rejected at runtime. See [Adapter Reference
Behavior](feature-adapter-reference-behavior.md) for the operation's contract and
[Adapter Ports](feature-adapter-ports.md) for its canonical arguments.

The crafted metadata is deterministic and operator-free. The landing title and
message are derived once per invocation, before any landing call, from the
change contract read at the delivery request's asserted head. The read is one
bounded git read of `chg-<ref>-contract.yaml` under a 256 KiB cap that refuses
rather than truncates. The derivation order is declared:

1. a declared `squash` pair supplies `squash.commitTitle` as the subject and
   `squash.commitMessage` as the message;
2. otherwise a declared `deliveryRequest` supplies `deliveryRequest.title` as the
   subject and `deliveryRequest.description` as the message;
3. otherwise the compatibility path applies: today's provider-asserted subject
   and the fixed message `Landed by the delivery lifecycle merge primitive.`

An absent contract record at the asserted head is the compatibility path and
never a refusal. A present record that cannot be read, does not parse as a
contract, or exceeds the cap refuses `merge.delivery-metadata-unreadable` with
the closed reason `read-failed`, `unparseable` or `over-cap`. A provider-asserted
title that differs from a declared `deliveryRequest.title` after the landing
subject's own whitespace normalization refuses `merge.landing-metadata-divergent`
with the closed reason `title-mismatch`; the refusal rewrites no request record,
and the correction is to rewrite the title from the contract or revise the
contract first. A declared `squash.commitTitle` and a declared
`deliveryRequest.title` must read `unchanged` through the same landing header
evaluator as any subject; a value the evaluator would normalize, fall back from,
or refuse makes the merge refuse `merge.landing-subject-unusable` with
`residual-non-conforming`, so every declared source lands byte-identically and
is never rewritten. The evaluator's other two closed reasons
(`prefix-over-budget`, `description-unfittable`) remain the refusals for a value
it cannot reduce at all; the compatibility path's provider-asserted subject keeps
today's normalization and fallback. Every one of these refusals precedes the
landing call, with zero landing calls, no transaction record, and no waiver
record beyond any waiver the run itself declared; a reason token is validated
before it is rendered as `contract-reason=` or `metadata-reason=`, so no title
byte or title-derived count reaches any output.

On the compatibility path the subject is decided from the delivery request's
provider-asserted title against the repository's Conventional Commit header
contract. Compliance is judged on the asserted line itself, under five
conditions: it is one line, it is trim-clean, it is itself a Conventional
header, it is at most 100 UTF-16 code units, and its description passes the
contract's exact case, emptiness, and full-stop rules. A compliant title is
transmitted byte-identically: no trim, case change, dash change, or truncation,
so a compliant internal double space and an uppercase scope survive. A
non-compliant title that carries a contract header is normalized
deterministically from the title's whitespace-normalized candidate: the
`type(scope)!:` prefix is preserved byte-for-byte, em and en dashes in the
description become `-`, the first description character is lowercased
locale-independently, internal whitespace collapses to one space, and a header
longer than 100 UTF-16 code units is cut at its last word boundary with a
trailing `,`, `:`, or `-` stripped; the result is re-evaluated and lands only
when it conforms. A title with no contract header — no header shape, an uppercase
type, or a type outside the eleven declared values — and a request with no usable
title take the deterministic fallback `merge(<ref>): squash <sourceRef>` — the
change ref, then the request's source ref. A subject that cannot be reduced to a
conforming header refuses `merge.landing-subject-unusable` with one of its three
closed reasons, rendered as `subject-reason=`. The fixed message is the
compatibility path's message; a derived pair carries the contract's own message
instead. No flag, free-form input, request body, interpolation, or provider prose
participates in either field.

**Declared residual.** The fallback `merge(<ref>): squash <sourceRef>` is
preserved byte-for-byte and is not a conforming subject: its type `merge` is
outside the eleven-value `type-enum`, so a landing that takes the fallback is a
red landing under the repository's commitlint contract. Its reach on the
compatibility path includes a provider-asserted title that carries no contract
header, not only a request with no usable title. This page therefore presents the
fallback as a declared gap, not a clean guarantee.

The landing verdict is provider truth only. `result=merged` requires a read-back
in which the provider asserts the request merged, and the provider's merge-commit
identity becomes the recorded landing identity; an absent merge commit is unknown
rather than derived. A parsed 4xx response is a definite provider refusal: it
carries the response status, appends no transaction, and is classified by exactly
one bounded post-refusal re-read of the same request — the effective
required-job row when the re-read finds a non-green declared required job,
otherwise `merge.sync-required` with reason `behind-unconfirmed` — while an HTTP
401 or 403 keeps the delivered `provider.auth.rejected` identity. Every
indeterminate landing — no status, a timeout, a 5xx, an unparsable body, a 2xx
without merged truth, or a failed already-merged read-back — records exactly one
`landing-unverified` transaction and refuses `merge.landing-unverified`. The
exact-head guard binds the landing to the evidence: the expected head is the head
the envelope verified, and a head that moved between verification and the landing
refuses `merge.gates-stale` with zero landing calls. A landing refused by the
provider is returned as a refusal and is never converted into a local commit, a
fallback landing, or a success by inference. Where an adapter declares the
landing a gap, `merge` refuses `merge.transaction-aborted` at exit 1 naming the
operation and its declared gap reason, with zero landing attempts, zero local
squash, and zero fallback — capability honesty instead of a silent local path. A
re-run over a request already recorded as landed replays `merged` with the
recorded identity and performs no second landing call; a recorded
`landing-unverified` is terminal until provider truth — a run without `--reland`
refuses without a landing call, the convergence replay reports `merged` with no
second landing once the provider asserts merged, and `merge <ref> --reland`
proceeds past the record exactly once through the unchanged freshness envelope
and probe and lands at most once.

**Landing releases the ref's peak-window park.** After a `merged` outcome — a
fresh landing or a replay — the command calls one typed queue act that releases
the landed ref's standing `peak-window` park records only: one released record
per occupying `peak-window` park, appended under one fence, and a second call
finds no occupancy and is a no-op. A ref with no standing `peak-window` park
writes nothing, and a dry run or a refused merge writes nothing. An `owner-hold`
or `liveness-stall` park is never released here — it keeps its own writer and is
left byte-unchanged — so the merge adds no second writer and changes no merge
authority or policy. A released record evaluates as no park, so a later
`dispatch resume <ref>` is not refused `dispatch.resume-parked`, and the
projection emits the `park-edge` only, never a fabricated `resumed`
([Provider Peak Pausing](feature-peak-pausing.md), [Scheduling Engine](feature-scheduling-engine.md)). The merge transaction's own ports and first-failure gate read are unchanged; the release is one optional act the command performs at its edge. A release that fails to land does not fail the merge: it is disclosed as the bounded warning `merge.park-release-failed: …` on the delivered warning channel, the merge still reports `merged`, the park stands, and the landed report is never rewritten.

The local squash landing and the local rebase-refresh remain declared,
seam-level-tested git capabilities with no composed caller: nothing in the
coordinator, daemon, dispatch, closeout, or merge path invokes them, and a
production-source scan with a mandatory failing control proves the absence.

**Substituted-seat evidence (GH-421).** When the change's lane records carry `seatSwitches` entries, the composed landing message carries an additive bounded `Substituted seats` block (at most `MESSAGE_SUBSTITUTED_SEAT_MAX = 8` entries naming each seat, the provider and model moved from and to, the cause and the duration in seconds), and `MergeContractMetadata` transmits `substitutedSeats` into the landing composition. No-substitution output is byte-identical to pre-change output, and no second-review policy gate is added: whether substituted work needs a second review remains the coordinator's call ([TDR-0103](../../decisions/TDR-0103-lane-survives-provider-exhaustion-park-or-move.md)).

The landing is provider-side, so the local checkout plays no part in it and a
change whose branch is checked out in a lane worktree lands normally. The one
local consequence is the post-landing `branch-deletion` step: git will not delete
a branch a linked worktree holds, so while the resolved change branch is checked
out in a linked worktree the step is recorded satisfied (`ok`) without deleting,
and closeout's delivered order — remove the lane's worktree, then delete the
branch — completes it. The step's check reads the worktree listing structurally (a
block is the main checkout exactly when its own git directory is the common
directory), skips a prunable registration whose directory is gone, and matches the
exact `refs/heads/<branch>` line, so a similarly named branch never defers a
deletion. A main-checkout invocation whose branch no worktree holds keeps the
delivered deletion: return the checkout to the base, then delete.

## Command surfaces

| Invocation | Outcome |
|---|---|
| `merge <ref>` | Land one delivery request through the provider-side landing call at the verified head; `result=merged` with `squash=` carrying the provider's merge commit on success, and the landed ref's standing `peak-window` park released. |
| `merge <ref> --dry-run` | Evaluate the merge-applicable set, append one verification record, land nothing: no waiver record, no transaction record, no git mutation, never `result=merged`/`squash=`. |
| `merge <ref> --reland` | Proceed past a recorded `landing-unverified` exactly once through the unchanged freshness envelope, probe and gate evaluation, landing at most once; a recorded `merged` transaction replays with no landing, and with no recorded transaction it refuses `merge.transaction-aborted` with detail `no-landing-unverified`. |
| `merge <ref> --waive <gate-id> --waived-by <principal>` | Declare an override; the authorizer is verified before any record or mutation. |
| `merge <ref> --waive ci-green --waived-by <principal> --waive-reason <text> --waive-fix-ticket <ref>` | Waive a non-own CI failure class (`systemic`, `flaky`, or `infrastructure`) with a principal, a non-empty reason and a fix-ticket reference; class `own` is refused for every principal, and the fix ticket receives one bounded comment listing before the waiver is recorded. |
| `verify deploy <ref>` | Read the deploy-job trace once and render `verdict=verified|unknown|failed`. |

Refusals are classified errors at exit 1 (or exit 2 for platform faults and
state-unverified): the text-mode summary keeps `result=refused` and names the
failed gate or condition with inline evidence and a remediation hint. Scripted
mode renders the shipped failure envelope (`error` + `runId`, no `data`).

`<ref>` is the declared work-item-ref grammar
(`^[A-Za-z][A-Za-z0-9]*-[0-9]+$`), the same `QUEUE_REF_PATTERN` the queue surface
validates. A shape outside it is refused `input.value.rejected` at exit `1`
before any read. The composition resolves a ref's work-item number through that
same pattern, so a prefix carrying a digit (`ABC2-12`) resolves to issue `12`
rather than being refused as unresolvable.

## Config-declared gate registry

`merge.gates` is an optional schema-versioned declaration
(`delivery.merge.gates.v1`); absent means the shipped default set. Each entry
declares a stable `id`, a recipe from the closed vocabulary
(`lifecycle-finalization`, `ci-green`, `push-parity`, `owner-gate`,
`squash-preflight`, `required-ci-job`, `tracker-freshness`), a surface
(`battery`, `merge`, or `both`), and optionally a class binding or a required CI
job. The default set is the five built-ins on the battery surface in shipped
order plus the merge-only `tracker-freshness` entry.

A declared set replaces the default wholesale and is refused as invalid
configuration when it omits a built-in, redefines a reserved built-in id with a
different recipe/surface/class, carries an unsupported version, contains a
duplicate or malformed entry, or carries an undeclared field. The effective
identity (schema version plus entry-id sequence) is recorded in every
verification and binds its validity.

`merge.gate-freshness` is the declared bound in seconds (default 1800). The
declared comparator is `>=`: at-bound is stale.

## Gate-verification record and freshness envelope

Every full evaluation that is not refused for narrowed suite breadth appends
exactly one fenced, post-append-verified record
(`delivery.merge.gate-verification.v1`, record kind
`merge.gate-verification`). The record has two producers: the shipped
`verify gates` run records the battery entries, and `merge --dry-run` records
the merge-applicable entries. A `verify gates` run
refused with `verify.narrowed-scope` appends no record and no capsule event, so
`merge`'s freshness read sees only the previous record. The record shape,
schema, derivation, and the one-append counting for every non-refused evaluation
are unchanged. The record carries the
change ref, head SHA, verification time, gate-set identity, per-gate verdicts
with bounded citations, and the observed tracker posture. An append failure is
a classified state failure and is never consumable evidence. `verify gates`
verdicts, citations, ordering, and human bytes are pinned byte-identically by
goldens; the append is the only output effect.

The gate-set identity both producers record is the schema version plus the full
declared (or shipped-default) entry-id sequence, resolved by the one gate-set
resolver shared by `verify gates` and `merge`. The envelope's binding rule is
total equality of that identity; a surface projection — the battery projection
for `verify gates`, the merge-applicable projection for `merge`/`--dry-run` —
selects which entries a producer evaluates and which verdict records the
payload carries, and never the identity the envelope binds. Under the shipped
default the two projections resolve the same declared sequence, so a
battery-surface record and a dry-run record carry identical identities, and
`merge`'s newest-record-wins read treats them identically.

**Merge evidence is full-tier only.** Every gate read on the merge path reads
the full-tier identity, `delivery.merge.gates.v1`: the freshness envelope over
`merge.gate-verification` records, the post-verification probe, and the
`gatesGreen` fact the `gates` state reads from a capsule `gate.outcome`. The fast
tier records its outcomes under `delivery.gate.fast.v1` instead, so a fast-tier
green is outside every merge read by construction and no guard code filters it: a
fast run can never be consumed as merge evidence, and the merge candidate still
needs a full-tier green for the current product, base and toolchain identities
([Verify Gates](feature-verify-gates.md#gate-tiers-and-outcome-reuse),
[TDR-0094](../decisions/TDR-0094-gate-outcome-reuse-and-ci-run-dedupe.md)).

`merge` reads the newest record and enforces: the record exists and is readable;
age ≤ the bound (at-bound stale); the recorded head SHA equals the resolved
request's asserted head (the single-target `verify gates` record binds its
`headSha` to that asserted full-hex source head when the resolved detail carries
one, and to the local checkout head otherwise);
the recorded gate-set identity equals the effective one. A violation refuses
`merge.gates-stale` with the age, bound, SHAs, set delta, and any probe
observation inline. Absent, torn, unreadable, or schema-incompatible state
refuses `merge.state-unverified` at exit 2; the row's remediation names the
working sequence — produce the verification with `verify gates <ref>` for the
same work item, then re-run `merge` — and that sentence is pinned byte-exactly
by test.

A record produced by `verify gates` carries all five battery verdicts, which
makes the recorded-verdict consumption live: a recorded not-green `ci-green`
refuses with the `recorded` attribution; a recorded fail on a battery-only
built-in (`lifecycle-finalization`, `push-parity`, `owner-gate`,
`squash-preflight`) refuses through the `merge.gate.<gate-id>.failed` family
with the recorded evidence, which carries no attribution or probe member;
`tracker-freshness` is freshly evaluated from the recorded tracker posture
against the probe; a recorded green `ci-green` is re-probed. On a clean PR —
every recorded battery verdict pass and a corroborating probe — the native
merge sequence `verify gates <ref>` → `merge <ref>` lands with no intermediate
step. `merge --dry-run` is an evaluation-only surface: it appends its
merge-applicable verification record and lands nothing, and it is never a
required pre-step on the landing path.

The **CI-only head read** the sync tail performs is a mode of `verify gates`
(`verify gates <ref> --head <sha>`), not a separate command: it reads the pushed
head's required checks with no open pull request, skips the lifecycle and
pull-request gates, and appends **no** verification record and no capsule event.
That is deliberate: a CI-only evaluation must not feed this freshness envelope, so
it can never be consumed as merge evidence. The envelope therefore accepts records
only from the two producers named above, and `--head` is a `gates`-only flag that
`merge` and `verify deploy` do not accept.

The base a lane merges is the base the sync fetched. Because an append-only sync
merge brings the fetched base into the change branch, a synced lane's head contains
the base, and its pull request is not behind at landing. The merge transaction
performs no fetch: it reads the head it verified and the provider's mergeability.
`merge.sync-required` remains the backstop for a base that moved after the lane's
fetch — `dirty` when the request reads conflicting with no landing attempt, and
`behind-unconfirmed` when the provider refused and the one bounded re-read cannot
separate an out-of-date head from another protection rule. The post-landing
`jaiship sync --open` re-sync runs the same bounded fetch, behind test and
append-only merge per open lane per invocation in that lane's worktree under the
separate engine re-sync budget (`trigger: "open-sync"`, no `iteration`), verifies
each synced head at the full tier with green gate reuse, and publishes only a
verified synced head through the delivered lane push use case (one
`dispatch.lane-push` record and a provider branch update); `merge` stays
byte-identical and performs no fetch or push.

## Change-branch resolution and convergence

The change branch comes from the change record read at the delivery request's
asserted head: one bounded open-request list read, a candidate set capped at
three under the declared convention, saturation evaluated before the candidate
count, and a candidate whose head is absent or not a full hex SHA refusing
without being read. Each candidate's record is read at its own head through a
bounded local read (at most two fixed-argv git invocations, 262 144 bytes,
no fetch) with the delivered pm-notes parse applied; acceptance is exact string
equality between the record's `branch` declaration and its own source ref, the
resolution source is `declared-at-head`, and no accepted candidate refuses
`merge.branch-unresolved` with one closed reason
(`declaration-missing`, `declaration-unusable`, `declaration-disagrees`,
`record-missing`, `record-invalid`, `record-unreadable`) under the declared
precedence. Where the open page offers nothing to resolve, one convergence
attempt resolves the delivery request identity by ladder — the newest recorded
`merge.transaction`'s `deliveryRequest`, then the newest gate-verification
citation identity's `deliveryRequest` — and reads that request by number. A
by-number read establishes merged truth only when the request reads merged; a
genuine by-number fault is the distinct declared provider outcome naming
`operation=github-delivery-request-detail`, never folded into zero. With no
resolved identity, or with neither identity reading merged, the attempt reads
the delivered merged-request read at the declared 20-entry fallback page limit
and decides from its additive matched-request-identities member: exactly one
identity replays from provider truth at exit 0 (`replayed=true`, zero record
reads, lands nothing), the empty set refuses `no-open-request` as a decidable
zero, more than one aborts `merge.transaction-aborted` naming each identity, and
a faulted fallback read is the distinct declared provider outcome naming
`operation=github-delivery-request-list` — never folded into zero. The open list
is never a precondition for merged truth: the by-number read is the first
merged-truth read and the delivered merged read is only the declared fallback.
A recorded `landing-unverified` whose request the provider now asserts merged
appends exactly one `merged` record with `replayed: true` and the resolved
identity; a recorded `merged` transaction appends none. Per-path delivery-request
provider requests peak at five: the open list; up to two by-number detail reads
(the newest transaction identity and the newest verification citation identity);
and the fallback merged read — its closed list at the 20-entry limit plus its own
review-thread query, neither suppressible. Duplicate matching delivery requests —
open or merged — are never ranked: `merge.transaction-aborted` names each
duplicate identity.

## Post-verification probe

One work-item read, one CI-workflow read, one check-run page on the resolved
head, and the delivered single-request mergeability read. The shipped default
set makes `ci-green` merge-applicable, so the effective merge projection is two
entries (`ci-green`, `tracker-freshness`); the required-check set is derived
once per invocation — every merge-applicable `required-ci-job` entry contributes
`job ?? id` and the CI gate contributes the repository-declared expected job set
read through the same delivered read the battery uses, validated by the
exported `expectedSetValid` rule. A tracker transition into an owner-attention
posture after verification refuses `merge.gate.tracker-freshness.failed` with
the transition and its age. A required name that is not green on the resolved
head — queued, running, canceled, skipped, failed, or missing — refuses on the
`merge.gate.<gate-id>.failed` family with the delivered reason; a page whose
SHA is not the resolved head refuses with the delivered head-unresolved reason
naming both SHAs and never passes; an unreadable or invalid expected job set
refuses naming the gate and never passes; the declared `battery`-surface
`ci-green` is the reviewed check-gate opt-out. A job neither declared nor in
the expected set is never gate evidence. The post-refusal checks posture reads
that same derived set —
`job ?? id` for every declared `required-ci-job` entry plus the CI gate's
expected set — so a non-green name neither entry declares produces no refusal and
the refusal stays `behind-unconfirmed`. When the freshness envelope is also violated,
`merge.gates-stale` is primary and the probe observation rides as additional
evidence.

The declared gate evaluation treats `queued` and `running` as not green with the
pending reason, and the probe uses the same per-job evaluation, so the
post-check is never narrower than the gate it post-checks. Every not-green
required-job refusal names its evidence source in one additive optional bounded
field whose vocabulary is the closed pair:

| Attribution | Meaning |
|---|---|
| `recorded` | The persisted gate verdict already reported that job not green; the evidence also names the gate's effective id, the job, and the verdict, which together identify the persisted `merge.gate-verification` record. |
| `probe` | The recorded verdict was green and the probe observed the job not green. |

The verification timestamp is not an evidence field: it stays on the persisted
verification record that the gate id plus job resolves to. Provider-required
checks remain the provider's authority — a provider refusal is classified, never
retried and never bypassed, and there is no second required-check evaluator and
no prose matching anywhere on the path.

## Classification and waivers

Every failure the production composition emits carries the `domainKind` its
resolved error-table row declares, and its exit is that row's declared
projection: the state-read and read-fault constructors derive both the kind and
the exit from the same resolved row, so `config.credential.missing` is a `config`
refusal at `user-validation` (exit `1`), never the contained `fallback.internal`
at exit `2`. The composition publishes its emittable failure-code set as one
named exported constant, `MERGE_COMPOSITION_EMITTABLE_CODES`, plus one declared
family type for `merge.gate.<gate-id>.failed`; the declaration is exhaustive by
construction over every code its refusal branches can emit — including the gate
family those branches emit — and it is a declaration only: it adds no row, kind,
or exit. The configuration-read branch contributes its forwarded codes:
they are declared in one tuple typed against the delivered configuration
taxonomy, so a code the taxonomy does not declare cannot reach the declaration,
and they are members of the emittable set like every other branch. A read fault
the table already declares is expressed through that declared identity: a
rejected credential is `provider.auth.rejected` at exit `1`, an unreachable or
malformed provider answer is `provider.outage` at exit `2`, and a request or
work item that does not resolve reports its own dedicated identity — a
non-resolving open request refuses `merge.request-unresolved` at exit `1` with
reason `no-open-request`, `ambiguous-open-request`, or `head-unresolved`, a
non-resolving work item refuses `merge.work-item-unresolved` at exit `1`, and
a change branch that does not resolve from the change record at the request
head refuses `merge.branch-unresolved` at exit `1` with one of its six closed
reasons. No reference-resolution outcome reaches
`merge.transaction-aborted`.

A credential-condition refusal's evidence is name-shaped, and it stays
name-shaped when the classified projection forwards (GH-394): beside the
declared reference name and the resolved source key, the refusal evidence may
carry the identifier-only source identity, the closed reason token, and the
fixed `(reason, style)`-keyed remedy text from the credential port's failure —
rendered on the refusal text as `credential-identity=`, `credential-reason=`,
and `credential-remedy=` lines beside the delivered
`credential-reference=`/`credential-source=` line. These are names and fixed
table text, never credential material: the name-only evidence rule's scope is
unchanged, and no secret can enter a landing-fault rendering because the
projection itself carries none.

The PDR-0003 two-row kind/class policy is consumed as declared and extended with
a per-class waiver-authorization policy: `owner-review` is never-merge and
owner-authored; `waiver` is defaultable. A declaration names the gate and the
authorizer. A gate with no class binding is never waivable. A never-merge gate
authorizes only the provider-resolved owner principal; an unresolvable principal
never authorizes. An unauthorized declaration refuses
`merge.waiver-unauthorized` naming the gate, class, and authorizer, and records
no waiver; the invocation remains in the audit ledger.

An authorized waiver is appended (`delivery.merge.waiver.v1`, kind
`merge.waiver`) before any landing mutation and persists regardless of the final
verdict. An owner-gate failure with no declaration refuses
`merge.owner-gate-override-without-waiver`. The board consumes recorded waivers:
a gate with a recorded owner-gate waiver is collected as `waiver`-kind with its
recorded authorizer, while an unwaived gate stays `owner-review` with
`waivedBy: null`; the board payload schema remains `delivery.board.v1`.

A `ci-green` waiver is the gate-class-specific path for a classified non-own CI
failure: `jaiship merge <ref> --waive ci-green --waived-by <principal>
--waive-reason <text> --waive-fix-ticket <ref>`. The declaration accepts
`systemic`, `flaky`, and `infrastructure` for any resolvable principal and
refuses class `own` (including the `unavailable-own` fallback) for every
principal through the existing `merge.waiver-unauthorized` row, reported with
the `own-failure-class` reason token. A missing or blank principal is
`unresolvable-principal`, an absent or empty reason is `reason-required`, and an
absent or blank fix ticket is `fix-ticket-required`, all on that same row; when
the tracker adapter declares no `write-comment` capability the declaration
refuses `fix-ticket-listing-unsupported` before recording. The waiver is
appended as `delivery.merge.waiver.v1` (kind `merge.waiver`, gate class
`ci-failure`) with the additive `checks`, `failureClass`, and `fixTicket`
fields, and the fix ticket receives exactly one bounded comment listing the
waived checks, class, reason, principal and change ref before the waiver record
is written. A dry-run merge resolves and classifies the declaration but writes
no listing and no waiver record. The four additive refusal tokens reuse
`merge.waiver-unauthorized`: no new error row and no new domain kind is added.

## Held landing and CI failure classification

A held landing is the recorded state of a red pull request whose evaluated
`ci-green` check has failed, bounded by `merge.held-landing-budget` in seconds
(default 1800 seconds; the declared comparator is `>=`, and a non-finite or
negative value is refused `config.value.invalid`). The **evaluated head** is the full-hex
`sourceHeadSha` returned by the delivered open-request read at evaluation time;
at the PR-tail it is the full-hex head just pushed by the final `push <ref>`
(the `dispatch.lane-push` head) confirmed equal to the open request's
`sourceHeadSha`. Eligibility requires folded workflow state `pr`, an open
delivery request whose `sourceHeadSha` equals the evaluated head, and the
evaluator's own bounded CI evidence read observing red — at least one normalized
failing check-run or a workflow run conclusion `startup_failure`. A
recorded `ci-green` failure is a `merge.gate-verification` record with schema
`delivery.merge.gate-verification.v1`, `headSha` equal to the evaluated head and
a `gates` entry with id `ci-green` and verdict `fail`; a workflow-start failure
is recorded as the failing check `workflow-start:<workflowName>` and classified
`infrastructure`.

The episode record is the change-shard kind `merge.held-landing` under the key
prefix `merge.held-landing:` with payload schema
`delivery.merge.held-landing.v1`. It carries `changeRef`, `headSha`,
`heldSince`, `observedAt`, `ageMs`, `budgetSeconds`, bounded `failingChecks`
(at most 8 names of at most 160 characters), `failureClass`,
`classificationBasis`, `status` (`held` or `cleared`), and the optional single
wake reference with its `wakeQuestionId`. The newest record per change and head
decides current state: a changed head starts a new episode, an unchanged red
observation at the same head appends nothing, green appends one `cleared`
record, and unavailable or truncated evidence appends nothing and never clears.
Held age is `nowMs` minus `heldSince`. Inside the same head and inside
`HELD_EVIDENCE_REFRESH_MS` (300000 ms) of the record's `observedAt`, no evidence
HTTP read is issued and the same-head record is reused; at or beyond the
budget the pass appends the deterministic owner-audience `decision-needed`
question once (see [Verify Gates](feature-verify-gates.md#held-landing-evaluation)).

Classification is pure over the bounded evidence bundle through the shared
classifier and applies the closed precedence `infrastructure` > `systemic` >
`flaky` > `own`. A `workflow-start:` check or `workflowStartFailed` flag is
`infrastructure`. A failing check whose name matches a failure on the
integration base head or on at most 3 other open requests is `systemic`
(declared check/job-name granularity; test-level identity is not read). The
classifier is episode-level flaky on a still-red episode whose same-head
attempt history carries any failed-then-passing rerun job or check in
`rerunPassedChecks`, even when the currently failing names differ. Any unavailable, timed-out, truncated or over-budget evidence read never
upgrades the class and yields class `own` with basis `unavailable-own`.

Each evidence pass spends at most `MERGE_EVIDENCE_MAX_REQUESTS` (16) HTTP
requests in the declared fixed order: at most 4 base reads (the failing head page
and the integration-branch page), 3 peer check-run pages
(`CI_EVIDENCE_PEER_PR_LIMIT` 3), and 9 workflow-run/attempt/job requests
(`MERGE_EVIDENCE_WORKFLOW_REQUEST_BUDGET` 9: one workflow-runs list read of at
most 10 runs (`MERGE_EVIDENCE_WORKFLOW_RUN_LIMIT`), at most 3 prioritized-run
attempts-list reads (`MERGE_EVIDENCE_ATTEMPTS_LIST_READS`), and at most 5 jobs
reads one per selected attempt (`MERGE_EVIDENCE_JOBS_READS`), with at most 5
attempts per run (`MERGE_EVIDENCE_ATTEMPT_LIMIT`)). The additive GitHub reader
`readWorkflowRunEvidence` supplies the normalized runs, attempts, jobs,
`startupFailureWorkflows` and `rerunPassedChecks`; the read is adapter-local and
adds no closed operation token, and non-GitHub providers classify `own`. The
pure evaluator pass is invoked from the delivered write-capable command paths —
`workflow next` on `pr` completion, the PR-tail `push <ref>` single bounded
observation, the `verify gates` battery path, and `merge` when it records a
`ci-green` gate-verification failure — with no supervisor, coordinator tick or
loop cycle required. The wake question is appended once at the declared budget
and surfaces on the blocker surfaces named in [Typed Blocker and Question
Channel](feature-blockers.md).

At the PR-tail, after a `pushed` verdict the push answer returns a typed additive `prOutcome` from one bounded open-request listing for the resolved repository and target: confirmed absence returns a `create-or-link` action carrying repository, target, delivery branch and head with zero waits and zero check-run polls, and racing-create reuse links that existing request identity when a concurrent matching PR appears instead of suggesting a second PR; a branch-matching request whose `sourceHeadSha` is absent or differs is `stale` with its request identity and head; a read-failed, page-saturated, ambiguous or unresolved-context listing is `unknown` with its reason — neither `stale` nor `unknown` suggests a second PR and push never creates a PR. A matching head yields one bounded `observed` snapshot (`pending`, `red`, `green` or `unknown`) from a single check-run page read (read failure or page saturation is `unknown`); push performs no bounded CI wait, no budget wait and no polling loop within `lane.ci-wait` or `merge.held-landing-budget`. On an observed matching head the head-specific held-landing evaluator runs once at the evaluated head, preserving the elapsed budget, the deduplicated wake (`q-held-<changeRef>-<headSha12>` appended once), the engine-owned ready path, and all merge-time checks including red and pending refusals, with no supervisor or external timer. Published merge reports carry the additive optional `timing` projection derived from recorded timestamps: `publicationToPrCreation` from the newest `dispatch.lane-push.recordedAt` at or before `prCreationRecordedAt` (the newest capsule `phase.transition` pr complete `occurredAt`; otherwise absent `missing-event`) to PR creation, `ciExecution` from PR creation to terminal CI, the newest `merge.gate-verification.verifiedAt` at the evaluated head, and `terminalCiToMerge` from terminal CI to the newest `merge.transaction.recordedAt`; a missing future event is absent with a reason and never zero, recorded timestamps only are used, existing records and wait defaults unchanged, and the fields carry refs, SHAs, check names and numbers only — no tokens or raw logs.

## Engine-owned landing

The typed policy flag `landing.engine-owned` is a boolean with default false:
absent or false records shadow decisions only and performs no landing or wake,
while true enables engine-owned landing and the gate wake. A non-boolean
value is refused `config.value.invalid`.

One pure bounded evaluator classifies a change at folded workflow state `pr`
from the engine's own facts into the closed classes `ready`, `gate` and `held`
with the closed actions `land`, `wake` and `hold`. The first rule is owner gate
precedence: an open owner gate (an unanswered owner-gate item, an applicable
unmet owner-signable add-on, or a tracker owner-attention label) classifies
`gate` unless a recorded authorized owner-gate waiver clears it. An unavailable
owner-gate, verdict, CI or finding fact then classifies `held` with
`evidence-unavailable`; an unsettled finding classifies `held` with
`finding-open`; non-green CI classifies `held` with `ci-not-green`; and a
verdict refusal classifies `held` with `verdict-not-ready`; only all-green facts
classify `ready`. A change not at `pr` records no class and no action and
carries the closed skip reason `skip-not-pr`. The closed reasons are
`verdict-not-ready`, `ci-not-green`, `finding-open`, `evidence-unavailable` and
`skip-not-pr`.

The pass records one additive change-shard record per change and head with the
kind `merge.landing-decision`, the payload schema
`delivery.merge.landing-decision.v1` and the key prefix
`merge.landing-decision:` under a closed validator. Its fields are `schema`,
`changeRef`, `headSha`, `class`, optional closed `reason`, `action`, `applied`,
`engineOwned`, `verdict` (the relied-on gate set identity `{schemaVersion,
ids}`, `verifiedAt`, `headSha` and `result`), optional `wake` (`questionId`,
`wokenAt`, `brief`, `verification`), optional `landing` (`transactionKey`,
`squashSha`), optional `failure` (`code`, `outcome`) and `recordedAt`. A repeat
pass or an identical class, action and policy mode for the same change and head
appends nothing.

With `landing.engine-owned` false the record is shadow-only (`applied: false`,
`engineOwned: false`) and neither a landing call nor a wake append occurs. With
the flag true a `ready` class lands through the delivered merge transaction and
its one provider landing seam at the verified head under the unchanged gate set
and freshness envelope, serialized per change, naming the consumed verdict and
the resulting `merge.transaction` reference (`transactionKey`, optional
`squashSha`); a `gate` class never lands and wakes once through the delivered
owner-audience gate question; a `held` class appends no landing wake and hands
off to the delivered held-landing evaluator. An unfinished engine-owned landing
keeps the delivered merge transaction state unchanged — a recorded
`landing-unverified` stays terminal until provider truth or `--reland`, a
pre-mutation abort lands nothing, a definite 4xx refusal appends no transaction,
and `merge.sync-required` means no landing — and is reported through the
invoking command's delivered refusal or result and warning channel plus the
record's `failure` fields with no retry loop and no automatic second landing.
The merge error table is unchanged.

## Mergeability refusal taxonomy

The decision rule is total over the four normalized mergeability states plus
absence, and every path is bounded:

| Observed condition | Outcome |
|---|---|
| `mergeable` | Proceed to the guarded landing. |
| `conflicting` | `merge.sync-required` with reason `dirty`, exit 1; no landing call, no rebase, no head mutation. |
| `not-mergeable` | Offer the guarded landing once — the provider is the authority on whether its protection rule blocks a behind, unstable, blocked, or draft request — and classify a parsed 4xx refusal with exactly one bounded post-refusal re-read of the same request: a checks posture over the effective gate set's declared `required-ci-job` entries yields the effective required-job row with its delivered reason; any other re-read, including one whose only non-green job the gate set does not declare, yields `merge.sync-required` with reason `behind-unconfirmed`, naming the observed provider state. A definite 4xx refusal appends no transaction. |
| `unknown` or absent | Exactly one bounded re-read of the same request, compared on the exact head: recovered reads classify by the rule above, a changed head refuses `merge.gates-stale`, and a still-unknown read refuses `merge.mergeability-unknown` at exit 2. The command never waits or polls. |
| Landing fired, provider truth not observed | `merge.landing-unverified` at exit 2 with consequence `unknown` and one recorded `landing-unverified` transaction; a run without `--reland` refuses without a landing call, the convergence replay reports `merged` once the provider asserts merged, and `merge <ref> --reland` proceeds past the record exactly once. |

`merge.sync-required` carries a closed `reason` vocabulary of exactly two values:
`dirty` (the request reads conflicting, so the sync cause is certain and no
landing is attempted) and `behind-unconfirmed` (the request was offered to the
provider, the provider refused, and the one bounded re-read cannot separate an
out-of-date head from another protection rule). The delivered four-value
normalization collapses `behind`, `blocked`, `unstable`, and `draft` into
`not-mergeable` and exposes no second provider signal, so a confirmed out-of-date
reason has no carrier and is not declared; prose matching is not a substitute.
The `behind-unconfirmed` remediation instructs the operator to update the
delivery branch onto the base by the normal path, re-verify, and retry, and
states that a refusal persisting after the sync means the protection rule is the
cause.

There is no internal refresh on the landing path. Each attempt performs one
bounded probe, at most one landing call, and at most one recovery read, and never
mutates the head: a local-only rebase cannot change what the provider accepts, and
a force push is not representable. An out-of-date request therefore resolves as an
instruction to the coordinator rather than as an internal loop.

`merge.rebase-conflict` is retained and reserved: it keeps its code, category,
projection, and remediation, stays in the composition's declared emittable set,
and is reachable from no delivered command path. Its removal or re-purposing is a
recorded revisit trigger tied to a coordinator-side sync action, never an
undocumented delete.

## Post-landing archive tag

After the landing is verified and before the branch is deleted, the merge
transaction archives the change as one annotated git tag. `MERGE_POST_LANDING_STEP_IDS`
is the ordered `archive-tag`, `branch-deletion`, `closeout-ready`; the
`branch-deletion` step records `ok` only after `archive-tag` succeeded or was
disabled, records `not-attempted` when the archive step kept the branch, and
never bisects the branch before the tag is created and read back.

The tag name is `archive/<YYYY-MM-DD>/<changeRef>`, dated by the UTC landing
instant. A `-2` or `-3` suffix is applied only when that exact tag name already
exists; distinct refs landing on one date stay unsuffixed, and an existing tag
is never moved or force-updated. The target is the merged pull-request head SHA,
while the squash commit SHA is carried in the `Squash` trailer. The tagger is
the landing actor's git identity at the landing instant date. The tag message is
rendered through the shipped `archive.tag.v1` template on the `tag` channel:
its subject is the raw tag ref name alone within `tagSubjectMax` 120, its body
is `Archive of <changeRef>` followed by the eleven ordered trailers
`Change-Ref`, `Title`, `Branch`, `Branch-Head`, `Base`, `Squash`, `Request`,
`Merged-At`, `Change-Folder`, `Steps` and `Commits` with one
`Steps: <stepId> <sha>` line per step and wrapped continuation lines within
`tagLineMax` 120; the template lives on the same five layers as the other
message templates and the typed landing facts are carried under `landing.*`
paths ([Commit Primitive](feature-commit-primitive.md), [Archive Landed Changes](feature-archive.md)).

`archive.enabled` (boolean, default `true`) gates the tag and `archive.sign`
(boolean, default `false`) requests a signed annotated tag. When archiving is
disabled the tag is skipped, the branch is still deleted, and the report names
the config layer that disabled it; when signing is requested an absent injected
signer fails closed without creating a tag. Before any tag is created, every
branch commit is scanned with the delivered secret scanner
(`SECRET_CONTENT_PATTERNS` and `SECRET_FILENAME_PATTERNS`) including paths not
reachable from the default branch. A credential finding creates no tag, keeps
the branch, reports the typed `refused` outcome carrying the finding class and
path, and publishes one owner blocker on the change arm.

Provider tag creation and read-back run through the `archive-tag` adapter
operation. Same-target rerun is idempotent and returns `already-present` with
no provider write; a different existing target refuses without moving the tag;
a provider failure or failed read-back keeps the branch and reports `refused`.
Missing archive ports fail closed before any tag or branch deletion. Each
outcome appends one `archive.created` capsule event under the `archive` writer
in the `delivery.capsule.event.v5` envelope ([Change Capsule](feature-capsule.md)),
and `archive retry <ref>` / `archive backfill --since <date or ref> [--apply]`
recover failed creates and historical landings without moving an existing tag
([Archive Landed Changes](feature-archive.md)).

Tag-triggered workflows, changelog tooling and version tooling exclude the
archive namespace: every workflow declaring a tag-push trigger excludes
`archive/**` (or declares no tag trigger), and the shared helper recognizes
`archive/<YYYY-MM-DD>/<ref>(-N)?` tag names.

## Landing evidence and convergence

With every enforced gate passing (by fresh verification plus probe, or a
recorded authorized waiver) the request lands through the one composed landing
call and the outcome is recorded (`delivery.merge.transaction.v1`, kind
`merge.transaction`) with the landing evidence, the refresh evidence,
waiver references, and post-landing step statuses (archive-tag,
branch-deletion, closeout-ready). The record's `squashSha` is the provider-asserted merge commit. The record and the report carry the additive optional typed `archive` outcome (`created`, `already-present`, `skipped-disabled` or `refused`) with its tag name, target sha, disabling layer, finding class and path, reason and landed commit count; a record without `archive` stays valid.
The record also carries the landing attempt's optional additive `deliveryRequest`
provider entity id, written by every merged, landing-unverified and
convergence-replay record; a record without it stays valid. When the post-landing `branch-deletion` step is satisfied by the worktree deferral, the step records `ok` and the branch is retained; closeout removes the lane's worktree and then deletes it.

`landing.shaOnBase` is retained with a narrowed, truthful meaning: it reports
whether the provider-asserted merge commit is contained on the base **only when a
local containment read answers for that identity**, and reports `unknown`
otherwise. Its value domain is `boolean | "unknown"`, the state-layer record
validator accepts exactly that domain so a written `unknown` round-trips through
the verified read, a legacy boolean record reads exactly as before, and the human
line renders the third state as `unknown`. After a provider landing with no fetch
the object is not in the checkout, so a production run reports `unknown` rather
than a locally derived `true`, and the field is never landing evidence — the
verdict is the provider's merged assertion plus the merge-commit identity.

A fired landing whose provider truth is not observed refuses
`merge.landing-unverified` at exit 2 with consequence `unknown` and records
exactly one `landing-unverified` transaction; a run without `--reland` refuses
without a landing call, the convergence replay reports `merged` with no second
landing once the provider asserts merged, and `merge <ref> --reland` proceeds
past the record exactly once through the unchanged freshness envelope and probe.
A clean pre-mutation abort refuses
`merge.transaction-aborted` at exit 1 with consequence `not_landed`.
`retryable` is always the emitted code's declared row value and never a
per-instance value, and a declared row may not carry `retryable: true` while
any cause reachable for that row requires an operator act before a re-run can
converge. `merge.transaction-aborted` therefore declares `retryable: false`
with a remediation that names the aborted pre-mutation condition and promises
no convergence — true of every cause it reaches: a waiver-append failure, a
declared landing gap, a duplicate matching delivery request (open or merged),
and `--reland` with no recorded transaction. A failing and a pending
required check share the `merge.gate.<gate-id>.failed` family row, whose single
`retryable: false` stays honest for every gate cause including the act-free
pending one: convergence that needs no act — a pending check — is carried by
the refusal's named reason and an accurate remediation, not by a different
`retryable`. A post-landing cleanup failure never flips a verified landing and
is never silent. A recorded `merged` transaction replays `merged` at exit 0 with
the recorded identity, zero landing calls, and no duplicate record; a recorded
`landing-unverified` whose request the provider now asserts merged appends
exactly one `merged` record with `replayed: true` and the resolved identity.

The recorded `merge.transaction` is the merged evidence anchor for closeout's read-only merged-diff sweep: the sweep reads the recorded merge commit and its parent to obtain one bounded added-line diff. Because `merge` performs no fetch, the squash object of a provider landing is not in the operator's checkout until a later operation fetches it, so the sweep degrades to `skipped-gap` with `merged-diff-unavailable` in that window; the sweep stays detection-only and its two honest repairs are deferred to their own decision. No merge contract, gate set, or mutation vocabulary changes for that consumer; closeout reads the record and performs no merge action. See [Closeout Transaction](feature-closeout.md).

## verify deploy

`verify deploy <ref>` resolves the deployment target deterministically, reads the
deploy job's execution trace once (executed steps with outcomes and produced
artifacts; no log bodies, no retries, no pagination), and compares it against the
declared expectation set (`merge.deploy-expectations`, or the provider-declared
fact where exposed). `verified` requires the declared steps executed successfully
and the artifacts present. Zero executed steps reads `unknown` with reason
`pipeline-created-never-ran` at `verify.deploy.trace-missing`. A status field
standing alone or contradicting the trace reads `unknown` with reason
`status-stale` at `verify.deploy.status-stale`. Failed steps read `failed` with
the step named at `verify.deploy.trace-failed`. No declared expectation or absent
evidence degrades to `unknown`, never `verified`. A trace-read fault is exit 2
with a declared existing platform identity, never a new `verify.deploy.*` fault
row. Negative verdicts are classified errors at exit 1 with `runId` and no
`data`; text mode keeps `verdict=` continuity.

**Declared residual.** `verify deploy`'s production target resolution remains a
stub: the command's delivered behaviour, its golden, and its error identities are
unchanged, and engine-verified deploy target resolution is *not delivered*. An
operator reading this page or the engine-first guide must treat deploy
verification as a residual gap rather than an engine-verified capability.

The reason↔identity map is total and bidirectional: absent executed-step
evidence (including a created-never-ran pipeline, which keeps that reason) maps
to `verify.deploy.trace-missing`, `status-stale` maps to
`verify.deploy.status-stale`, and a failed step maps to
`verify.deploy.trace-failed`. No fourth reason and no fourth row exists, and
every row is reachable from its reason.

## Error identities

The machine table declares a `merge` domain kind with fifteen concrete rows
(`merge.gates-stale`, `merge.waiver-unauthorized`,
`merge.owner-gate-override-without-waiver`, `merge.rebase-conflict`,
`merge.state-unverified`, `merge.landing-unverified`,
`merge.transaction-aborted`, `merge.sync-required`,
`merge.mergeability-unknown`, `merge.branch-unresolved`,
`merge.request-unresolved`, `merge.work-item-unresolved`,
`merge.landing-subject-unusable`, `merge.landing-metadata-divergent`,
`merge.delivery-metadata-unreadable`) and the one open-slot
family `merge.gate.<gate-id>.failed`; the `verify` kind carries
`verify.deploy.trace-missing`, `verify.deploy.status-stale`, and
`verify.deploy.trace-failed`. Every row is documented and machine-declared
together; the family slot is validated against the effective declared gate set,
with no pattern widening.

`merge.landing-subject-unusable` is category `user`, non-retryable, consequence
`not_landed`, projection `user-validation` at exit `1`, and carries exactly one
closed reason token (`prefix-over-budget`, `description-unfittable`, or
`residual-non-conforming`). It covers both a provider-asserted subject on the
compatibility path and a declared `squash.commitTitle`. It precedes the landing
call, starts zero landing calls, and appends no transaction record; the human
render validates the token before emitting `subject-reason=`, so no title byte
or title-derived count reaches any output.

`merge.landing-metadata-divergent` is category `user`, non-retryable,
consequence `not_landed`, projection `user-validation` at exit `1`, and carries
exactly one closed reason token (`title-mismatch`). The provider-asserted title
differs from the contract's declared `deliveryRequest.title` after whitespace
normalization; the refusal names no title bytes, rewrites no request record,
starts zero landing calls, and appends no transaction record.

`merge.delivery-metadata-unreadable` is category `user`, non-retryable,
consequence `not_landed`, projection `user-validation` at exit `1`, and carries
exactly one closed reason token (`read-failed`, `unparseable`, or `over-cap`).
A present contract record that cannot be read, does not parse as a contract, or
exceeds the 256 KiB cap reaches it before the derivation; an absent record is the
compatibility path and never this row. It starts zero landing calls and appends no
transaction record.

| Row | Category | Retryable | Consequence | Projection | Exit |
|---|---|---|---|---|---|
| `merge.sync-required` | user | no | `not_landed` | `user-validation` | 1 |
| `merge.mergeability-unknown` | platform | yes | `not_landed` | `platform-provider` | 2 |

`merge.sync-required` also carries its closed `reason` pair; the family row
carries the not-green required-job findings and, where the finding came from a
declared required job, the `recorded` or `probe` attribution. A declared landing
gap is refused through the delivered `merge.transaction-aborted` row and adds no
identity. Engine-owned landing adds no new error row: the table stays at
fifteen concrete rows plus `merge.gate.<gate-id>.failed`, and an unfinished
engine landing reuses the delivered `merge.landing-unverified` and
`merge.sync-required` identities.

## Invariants

- The five built-in gate ids stay reserved and mandatory in any declared set.
- `merge --dry-run` performs zero mutations: it appends one verification record
  and never a waiver record, a transaction record, a git mutation, a fix-ticket
  listing, `result=merged`, or `squash=`.
- The held-landing pass is bounded at `MERGE_EVIDENCE_MAX_REQUESTS` 16 requests
  per pass, reuses a same-head record inside `HELD_EVIDENCE_REFRESH_MS` (300000
  ms), and never appends from an unavailable or truncated read.
- The landing pair is derived once per invocation from the change contract read
  at the request's asserted head, in the declared order: `squash`, else
  `deliveryRequest`, else the compatibility path's provider-asserted subject and
  fixed message. An absent record is the compatibility path; an unreadable,
  unparseable, or over-cap record refuses `merge.delivery-metadata-unreadable`,
  and a provider-asserted title divergent from a declared
  `deliveryRequest.title` refuses `merge.landing-metadata-divergent` with
  `title-mismatch`, each before the landing call and with zero landing calls.
- The landing subject is decided once per invocation against the repository's
  Conventional Commit header contract and before the landing call: a compliant
  provider title is transmitted byte-identically, a non-compliant
  contract-header title is normalized from its whitespace-normalized candidate
  and re-evaluated, a title with no contract header takes the preserved
  fallback, and an unrepairable subject refuses `merge.landing-subject-unusable`
  with zero landing calls and no transaction record. A declared
  `squash.commitTitle` is evaluated through the same contract.
- No daemon or dispatch path composes the merge mutation surface; the merge
  command is the only composed producer of the lifecycle merge, and it composes
  exactly one landing mechanism — the closed `merge-delivery-request` operation.
  The local squash landing and the rebase-refresh stay declared git-seam
  capabilities with no composed caller.
- No path mutates the head it verified: there is no internal rebase, no fetch,
  no push, and no force, bypass, auto-merge, queue, or blind landing-retry
  variant; the mutation union cannot express them, and a production-source scan
  runs with a mandatory failing control. `--reland` is a supported
  proceed-past-unverified operation, not a retry: it runs the unchanged freshness
  envelope, probe and gate evaluation and lands at most once. The base fetch the
  sync performs is a sibling
  git-adapter seam, not a member of the merge seam: the merge seam declares no
  network and no remotes, and its no-fetch scan stays green.
- The composition's declared emittable set (`MERGE_COMPOSITION_EMITTABLE_CODES`
  plus the declared `merge.gate.<gate-id>.failed` family) is exhaustive over
  every code its refusal branches can emit, and every emitted pair resolves to a
  row whose declared kind equals the emitted kind, so `fallback.internal` is
  reachable only for a genuinely undeclared failure.
- Secrets, payloads, titles, bodies, and log lines never reach output or records;
  the single redaction chokepoint covers every surface.
- Reads are bounded (one verification read, one work-item read, one check-run
  page, one request-detail read for the merge decision, at most two by-number
  delivery-request identity reads on a convergence attempt, at most one fallback
  merged-list read at the declared 20-entry page limit with its own
  review-thread query, at most one post-refusal re-read, at most one
  unknown-recovery re-read, one deploy trace read) and outputs are bounded
  (65 536-byte machine data; 24-line/4 096-byte human summaries) with explicit
  `+N` marks.

## Quality evidence

The enduring coverage map is the [merge and verify-deploy test specification](../../quality/test-specs/test-spec-merge-verify-deploy.md). The enduring coverage spans the production composition's reachability and classification (`merge-production-composition`, `merge-dry-run`, `merge-classification`, `merge-classification-conformance`), the landing mechanism, its contract-derived title and message, and its evaluated landing subject (`merge-landing`, `merge-landing-metadata`, `merge-landing-metadata-compat`, `merge-delivery-metadata-divergent`, `merge-delivery-metadata-unreadable`, `merge-head-guard`, `merge-landing-retirement`, `merge-landing-subject`, `merge-landing-subject-refusal`, `merge-landing-contract`), the refusal taxonomy (`merge-refusal-taxonomy`, `merge-refusal-surface`, `merge-refusal-rows`), the required-check contract and attribution (`merge-required-job-probe`, `merge-probe`, `merge-check-path-scan`), the retained git-seam capabilities (`merge-git-seam-capabilities`), the post-landing deferral for a branch held by a linked worktree over real repositories (`merge-production-composition`, `dispatch-production-worktree`), idempotent replay (`merge-convergence`), and the named-defect regressions `defect-f1-merge-refusal-containment` and `defect-f8-serial-merge-churn`. The shipped verify-gates composition's record persistence and its counting and narrowed-refusal no-append posture (`verify-gates-persistence`), the native `verify gates` → `merge` landing sequence, the absence fail-closed cell, the byte-exact remediation pin, the shipped-record identity fixture, and the recorded-verdict consumption cells extend that map. The determinism, budget, bounds, state-write, privacy, and verify-gates rows of that specification are unchanged.

## Related

The post-landing `jaiship sync --open` re-sync re-synchronises open lanes and
delivery requests through the bounded fetch/behind/append-only merge under the
separate engine re-sync budget, full-tier verification with green gate reuse, and
verified-head publication through the delivered lane push use case; `merge` stays
byte-identical and runs no fetch, push, or automatic re-sync inside its
transaction.

[Verify Gates](feature-verify-gates.md) · [Owner-Gate SLA](feature-owner-gate-sla.md) ·
[Configuration Layer](feature-config-layer.md) · [State Layer](feature-state-layer.md) ·
[Adapter Ports](feature-adapter-ports.md) · [Adapter Reference Behavior](feature-adapter-reference-behavior.md) ·
[Closeout Transaction](feature-closeout.md) ·
[Result Contract and Error Table](feature-result-contract.md) · [Commit Primitive](feature-commit-primitive.md) ·
[Engine-first Delivery Operations](../../guides/engine-first-operations.md) ·
[TDR-0031 — Engine-first evaluation surfaces](../../decisions/TDR-0031-engine-first-evaluation-surfaces.md) ·
[ADR-0012 — Provider-side landing path](../../decisions/ADR-0012-provider-side-merge-landing-path.md)

## Scheduling engine reconciliation (GH-237)

The scheduler reads the delivered deploy verdict and the producer repository's
own `merge.deploy-expectations`; it never executes a merge or evaluates a gate.
A dependent merge action is eligible only after the producer has landed and,
where expectations are declared, the verdict is `verified` with evidence.
Unknown, failed, or unreadable traces hold the dependent at `deploy-unverified`,
never green; a producer with no declared expectation passes on landing with
`deploy: not-declared` evidence. Deploy verdict reads are bounded at three per
scheduling pass and memoized per producer, and an exhausted budget holds the
dependent `deploy-unverified` with reason `read-budget-exhausted`. Expectations
are resolved through an injected producer-root port from the roots recorded on
queue entries only: the producer's entry-recorded root is matched to the
producer entry's recorded normalized repository key by exact string equality,
and the invocation checkout's configuration is never substituted. No matching
recorded root, two distinct roots claiming one key, or a missing, unreadable, or
invalid matched config is `unknown`, never `not-declared` or `verified`. See
[Scheduling Engine](feature-scheduling-engine.md).
