---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://www.x.com/juliusz)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/07-parallelism.md
---
# 07. Affected paths and parallelism

`../parallel-delivery.md` names four strategies for deciding overlap. This pack keeps one:
strategy 3, structured plan locations. The Work section of the contract lists the exact
locations each phase will modify, and the scheduler computes overlap mechanically. Its
strategy 4, the hybrid default, is not adopted here: neither declared areas nor a
coordinator's judgment enters the verdict, and an undeclared scope serializes. The concept's
open question 3, where the declaration lives, is answered by the paths of the Work section;
the ticket's typed block carries advisory hints. This file makes the computation concrete
and adds the audit that keeps the declaration honest.

**The word lane.** Here, and in the typed engine, a lane is the execution of one change in
one worktree. The long-lived virtual team that `../parallel-delivery.md` calls a lane is
another thing, and this pack does not use the word for it.

## Why paths live in the Work section

- The Work section is the only place that knows **when** a path is touched (the phase) and
  **why** (the step). The scope knows the components; the diff knows the aftermath.
- The scheduler needs the declaration **before any code exists**. A prediction from the ticket
  is coarse; a declaration from the Work section is precise.
- The audit needs a baseline. A declared path that is not modified, or a modified path that
  was not declared, is evidence about the declaration's quality.

## Granularity

- **File-level, explicit.** Every file the phase will modify is listed, even a one-line change
  in a large folder. The owner's rule: if a tiny file in a folder is modified, it is in the
  plan.
- **Access.** Each path is `read` or `write` (decision 30). A path that belongs to an `API-` item
  is read or written for that interface: a write may change its shape, a read uses it. Two lanes
  that only read the same interface can run in parallel; a lane that writes it and a lane
  that reads it cannot, unless the reader is updated in the same lane.
- **Edit.** `add`, `modify`, `delete`. A delete is a write for conflict purposes.
- **Globs are conservative.** A glob expands to the files it matches when the contract is
  validated; an unmatched glob is a lint warning. A glob that matches a large tree serializes
  the change; the contract author is encouraged to enumerate.
- **Generated files and lockfiles** carry `generated: true` on their path entry
  (`03-schemas.md`) and serialize by default.
- **Scheduler fields.** A phase carries scheduler fields, unchanged in name and meaning from
  the plan of today (`leases`, `weightClass`, `doneArtifacts`): designed inputs of
  `DeliveryTier` and `LaneLease` in `../primitive-catalogue.md` (Q52).

## Conflict classes

| Class | Definition | Decision |
|---|---|---|
| `disjoint` | no path overlap | parallel |
| `read-only-overlap` | one reads a path the other writes, and the path is not an interface | parallel, with a note; the reader re-syncs if the writer lands first |
| `write-overlap` | both write the same path | serialize |
| `interface-overlap` | one changes an interface the other reads | order by dependency; the reader waits |
| `test-overlap` | both modify the same test file or fixture | serialize |
| `order-dependency` | the Work section declares `dependsOn` a change that is not merged | wait |
| `generated-or-lockfile` | a lockfile, a generated inventory, or a snapshot | serialize |

Conservative default: an undeclared or fuzzy scope serializes. The cost of a false serial is
wall-clock; the cost of a false parallel is a merge conflict and a retro.

## The algorithm

```text
conflicts(A, B):
  writesA = paths(A, edit in {add, modify, delete})
  writesB = paths(B, edit in {add, modify, delete})
  if writesA ∩ writesB != {} -> write-overlap, serialize
  interfacesA = the paths of the API- items in the contract of A
  interfacesB = the paths of the API- items in the contract of B
  if interfacesA ∩ interfacesB != {} and one writes what the other reads -> interface-overlap, order
  if tests(A) ∩ tests(B) != {} -> test-overlap, serialize
  if A.dependsOn contains B or B.dependsOn contains A -> order-dependency, wait
  if generated(A) ∩ generated(B) != {} -> serialize
  else -> disjoint or read-only-overlap, parallel
```

The comparison is computed on the declared path sets, not on the diff. The diff is the audit's
job.

`jaiship contract conflicts <ref> <ref>` gives the verdict. It runs at admission to delivery
and again before the pull request, because either contract may have been revised in between.
The queue runs it pairwise for every ready change, and the brief shows each verdict that
concerns the change (decision 53).

## Scheduler decision

- `parallel`: both lanes may run; the queue grants both leases if the per-repository cap
  allows it.
- `serialize`: the second change waits for the first to land. It is parked before `delivery`,
  the queue admits it when the first has landed, and its bundle then carries a rebase note.
- `order`: the reader waits for the writer; the dependency is explicit in both contracts.
- `read-only-overlap`: parallel; the reader's bundle carries a note that the path may move,
  and the reader re-syncs at its next phase boundary.

**Admission is the guard of `delivery`.** A change that waits is parked. The queue admits it
when three facts hold: the preflight is green on the current base, the conflict verdict is
computed, and the per-repository cap allows the lane. The preflight runs again there because
the base may have moved while the change waited (decisions 53 and 54). A park is a state of
the lane in the typed engine, not a state of the change (`ParkState` in
`../primitive-catalogue.md`; `12-deterministic-core.md`).

The decision is recorded with the contract revisions that produced it, so a later conflict is
evidence about the declaration, not a mystery.

## The audit after landing

```bash
jaiship retro conflicts GH-416 --base origin/main-tools
```

`retro conflicts` runs after a change has landed, over the diff of the landed change, and
writes nothing (`04-cli.md`): its output is the retrospective's input. The audit compares the
declared paths of the Work section with the diff. It is a **learning signal**, not a gate for
an ordinary miss:

- A modified path that was not declared: `change.paths.undeclared`. Recorded as drift, and a
  warning of the lint, never an error. The merge authority resolves any conflict, and the
  retro compares the planned manifest with the actual diff.
- A declared `modify` path that is unchanged: `change.paths.unmodified`. Usually a stale
  declaration; the contract author updates it.
- A declared `add` path that exists: a duplicate or a rename; the contract author resolves it.
- A path outside the change's scope: `change.paths.out-of-scope`. The lint fails on it before
  the pull request, because it is a scope breach, not a planning miss; the audit names it.
- A path in a protected area (a security-sensitive file, a merge policy, a permission file):
  the same. The lint fails on it, and the audit names it.

The retrospective reads the output with the contract revision, the actual diff and the
conflict class. The misprediction rate is the share of audits with an undeclared path or a
false parallel. The rate is the learning loop: it improves the templates of the Work section,
the path-suggestion tooling, and the conflict strategy.

## Example

Change A (`GH-416`) and change B (`GH-417`) both declare the path
`packages/cli/src/production.ts` with `access: write` and `edit: modify`.

```text
jaiship contract conflicts GH-416 GH-417
verdict: serialize
reason: write-overlap on packages/cli/src/production.ts
order: GH-416 first (older contract revision); GH-417 rebases after it lands
```

The second lane's coder bundle includes:

```markdown
## Order note
Serialized behind GH-416. Rebase after it lands. The shared write path is
packages/cli/src/production.ts. Your phase PH-02 must re-read the composed program after the
rebase; do not assume the registration block is unchanged.
```

## Integration with the existing work

- #439 (T6, which absorbs #405): the declared paths are the input to the lock and to the
  verdict; the lock is the enforcement, the declaration is the contract.
- #412 (parallel lanes): the lease and the cap consume the conflict verdict; the lane's
  worktree isolates the write.
- #367 (queue readiness): the queue stores the verdict and the order; the PM brief shows it.
- The retro subsystem: the misprediction rate is a retro metric, per strategy, as
  `../parallel-delivery.md` proposes.

## Limitations

- A contract cannot declare what its author does not know. A refactor that touches fifty
  files through a codemod is better declared as a glob with a serial default.
- A rename can hide a write overlap; the audit catches it after the fact.
- A test fixture shared by two changes is a write overlap even if the tests are different.
- The declaration is a prediction until the code exists. The audit is the truth; the retro is
  the learning loop.
