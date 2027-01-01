---
ados_distribution: internal
id: SPEC-DELIVERY-ORDER
status: Current
created: 2026-12-12
last_updated: 2027-01-01
owners: ["engineering"]
service: delivery-os
summary: "The declared-path overlap read and the prep wave: `queue plan --overlap [<ref>...]` reports the pairwise declared-path matrix, the shared files with their declaring refs and the conflict-prone flags, then one deterministic delivery order and cap-bounded concurrency waves with reasons; a missing, unreadable or empty declaration is reported and serialized alone rather than treated as no-overlap; the order and the delivered lane admission resolve the same declared-scope source and compare with the same pairwise engine; `dispatch wave <ref>...` starts contract-only prep lanes bounded by `lane.max-concurrent-lanes` and reports the remainder held; and declared paths stay advisory, with a changed path outside the declaration a contract revision and never a silent widening."
links:
  related_changes: ["GH-497", "GH-472", "GH-496", "GH-439", "GH-442"]
  related_decisions: ["ADR-0003", "TDR-0050", "TDR-0080"]
  contracts:
    - "packages/core/src/contracts/queue.ts"
    - "packages/core/src/contracts/dispatch.ts"
    - "packages/core/src/domain/plan-overlap.ts"
---

# Feature: Delivery Order and Prep Wave

## Overview

A delivery queue of one ticket at a time hides the one fact that decides whether
two changes can run together: which files each change will touch. The overlap
read answers that question from the contracts the changes already hold, and the
prep wave contracts several tickets in parallel before any of them delivers.

`jaiship queue plan --overlap [<ref>...]` is read-only. Given refs it reads each
ref's declared scope from the change's contract projection (the same reader
GH-472 lane admission uses); with no refs it reads up to sixteen queued entries
and reports each ref without a declaration as `missing` rather than omitting
it. It returns one `delivery.queue-overlap.v1` payload: the pairwise
matrix, the shared files with the refs that declare them, the conflict-prone
flags, one deterministic order, the suggested waves, the findings and the next
wave.

`jaiship dispatch wave <ref>...` is the prep wave. Every started lane receives
the contract-only prompt: clarify the scope, write the contract through the
`contract` family, plan the proofs and the work, pass `lint change` and
`preflight`, and stop. The prep lane never enters delivery.

## The declared scope

A ref's declaration is observed in one of three states:

- `declared` — the contract's work section (projected onto `delivery.plan.v1`)
  names at least one file, folder or package pattern;
- `missing` — no contract and no plan artifact exist, or the declaration names
  no path;
- `unreadable` — an artifact exists but cannot be served or parsed.

The declared paths are advisory: they are the plan, not an enforcement gate. A
path changed outside the declaration is a contract revision through the
`contract` family (`plan.scope.undeclared-paths` classifies the touch), never a
silent widening of the declaration after the fact.

## The matrix and the flags

Every unordered pair of readable declarations is compared by the delivered
pairwise engine, so a `parallel` verdict means the engine found no shared
declared path and a `run-in-sequence` verdict carries the shared paths, the
ordering and the reason the engine recorded. A pair with an unreadable side is
`unknown`, never `parallel`.

Each pairwise matrix row and order entry also carries the additive same-repository conflict fields `conflictVerdict`, `conflictClass`, `lockClass`, `conflictReason` and `order` for the compiled scopes stamped with the merge-base `lockClasses` table and the single invocation repository identity: a hard overlap yields `serialize`/`hard-lock` with its deterministic order, a soft shared write overlap yields `parallel` with advisory order and lock class `soft`, and two different non-empty repository identities yield `parallel`/`disjoint`/`different-repository` even for identical relative paths. Identical relative paths in another repository are never a conflict and never serialize the order.

Three conflict-prone classes are reported with the refs and the paths that
raised them:

- `protected-path` — a declared path matches the surface map's `protected`
  patterns, or the contract carries the `protected-path` flag;
- `config` — a declared path is the repository configuration the ticket names
  (`.jaiship/config.yaml`), or the contract carries `environment-bound`;
- `shared-contract` — a shared path matches the surface map's `contract`
  patterns, or the contract carries `contract`.

## The order and the waves

The order is a topological sort over the sequence verdicts. The engine records
an ordering for a shared-path sequence; where it records none, ties break by
canonical reference text. A contract projection carries no `interactions`, so a
declared producer/consumer pair is not expressible through the contract's scope
and the contract order is a text tie-break; a plan artifact that declares
interactions keeps the engine's ordering. A cycle the pairwise engine cannot
separate keeps every ref, ordered by text.

Waves are packed greedily in that order: a ref joins the earliest wave that holds
no conflicting ref and is below `lane.max-concurrent-lanes`. A ref that cannot
join an earlier wave because of a conflict is `serialized-after` that ref; one
that could not join because the wave was full is `independent` in the later wave.
A single-ref wave that conflicts with an earlier wave is serialized after it.

The post-landing consumer of these decisions is the read-only conflict-prediction
audit `retro conflicts <ref> --base <base>` (GH-442): once the waves land, the
audit recomputes each recorded prediction through the delivered
`compileContractScope`/`evaluateContractConflict` engine against the actual
landed diffs, so the declared-path ordering decisions are checked against what
really collided — the declared-path drift (`undeclared`, `unmodifiedDeclared`),
the mispredicted rows and the design-pack rate are reported without writing
anything and without gating a merge.

A ref with a `missing`, empty or `unreadable` declaration never shares a wave with
another ref and carries a finding (`delivery.order.declaration-missing` or
`delivery.order.declaration-unreadable`). It is placed after the readable refs,
and `nextWave` always names the first fully readable wave, never an undeclared
ref. Absence of a declaration proves nothing and is never read as independence.

The payload echoes the cap it respected; no wave and no `nextWave` exceeds it.

## Agreement with lane admission

The read and GH-472 admission read the same declared scope (the contract
projection or plan artifact under the change folder) and compare with the same
pairwise engine. A pair the read calls `parallel` is admitted when both refs
claim a lane; a pair it serializes is refused `queue.lease-conflict` naming the
shared paths. Only a hard-locked overlapping path serializes and refuses at admission: a soft overlap is admitted and reported non-gating, and a live lane recorded in another repository contributes no lock. The read adds no enforcement of its own: admission is decided at
claim time, and a declaration that changed between the read and the claim is
observed at the claim.

## The prep wave

`dispatch wave <ref>...` accepts one to sixteen canonical refs and no form flag.
It starts at most `lane.max-concurrent-lanes` prep runs concurrently — each on
the delivered dispatch run path with the prep prompt selected — and reports every
started ref's outcome beside every held ref with reason `lane-cap`. A later
invocation starts the next held set; nothing is chained automatically. A missing,
non-canonical or duplicate ref, an unknown flag or an unreadable harness
resolution refuses before any session starts.

## Bounds and posture

The matrix is bounded at 128 rows and the shared-file list at 64; a cut sets
`truncated`. The conflict-prone flags come from the repository surface map at
the merge base; an unreadable map is disclosed as `surface-map=unreadable`
rather than read as "no protected or contract path", so a missing flag is never
mistaken for a clean one. The read performs no write, no fence, no network call
and no ambient credential read. The wave starts no session until its grammar is
clean, and it never exceeds the configured cap.

## A delivered wave and its measurement

A wave's delivery follows the published order: the first wave runs, and the next
starts as its slots free. The payload exposes the facts the retrospective needs
— the ordered steps, the waves with their reasons, and the shared files with
their declaring refs — so the merge-conflict rate of a delivered wave is
measured from the delivery record and the published conflict surface and
recorded in the change's pm-notes. This change publishes the order and records
the planning measurement for its own delivery (zero conflicting merges observed
at PR-open); it does not execute a parallel wave, because this repository
resolves `lane.max-concurrent-lanes` to one.
