---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/juliusz)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/17-roadmap.md
---
# 17. Roadmap: tickets that each deliver value alone

Status: **Confirmed for delivery** (2026-11-29, after the owner's review). Decisions 34 to 76 in
`14-review-decisions.md` govern it; the owner approved the concept, delegated the remaining
choices to the CEO and asked for delivery to be planned now, with reversible refinements tuned
after observed use. Nine tickets, T0 and T1 to T8, delivered
from the top; epic #440 in the tracker. Every ticket below is worth merging on its own: if the
work stops after any of them, nothing is left half-built. The order follows value and dependency,
and each ticket has one numeric criterion.

## The tickets

| # | Ticket | Scope | Value on its own | After | One numeric criterion |
|---|---|---|---|---|---|
| T0 (#441) | Identifiers: the register and the lint | The base registry of the identifier catalog as a machine-readable register the tool reads: prefix, scope, allocator, body style and width, with rule R12 for scoped identifiers. A lint, in CI, that checks R5 (a confusable prefix), R11 (a well-known abbreviation) and the grammar against it, over the registers and the concept documents, and from T2 on over every contract. The six change-local rows of decision 47 and the two legacy rows of decision 73 (`C-`, `NFR-`), with the evidence that establishes each legacy meaning | A prefix that collides, and an identifier off its grammar, are caught by a tool and not by a reader; the contract lint of T2 has something to read | #408, the vocabulary rename, which conflicts with anything in flight. #419 precedes the epic in the plan's order and is not a technical dependency of the register | Zero prefixes in live use without a row, and the lint green over every register |
| T1 (#434) | Typed working state and cost | Typed commands for open items (blockers, questions, decisions, owner gates), under the write transaction: a per-change lock, an expected revision and an idempotency key; a write that does not validate changes nothing. Cost: live cost is derived by joining the telemetry Jaiship already captures by `runId` to the phase and the gate, with no new telemetry field unless the join cannot answer (decision 62); `spend change` reads it live, and the cost of a landed change; at closeout the tool writes one aggregate cost record per change to `measurement-baseline.yaml` (the measurement log the decisions name, ODR-0002 DC-5), whose spine becomes one row per change folder in place of one row per PM-notes file; the four figures are registered as `MET-` rows with `INS-` slices. The event log carries the kinds the state fold needs (Q51, answered: decisions 71): the five of the schema plus `capsule.opened`, `commit.landed`, `change.classified`, `contract.written` and `phase.transition`, with a state generation beside the content revision | The corruption class is gone (a hand-edited ledger that breaks verification); from the first change on, cost is measured instead of guessed | T0 (#441) | Zero artifact-caused verification failures over the first ten changes; acceptance: the cost of a change reads correctly after its merge and the removal of its worktree |
| T2 (#435) | One contract, lint and preflight | The `contract` command family (sections, criteria, obligations, decisions, phases, steps, flags), written by the contract author, a new agent whose prompt this ticket installs; the specification writer and the plan-writer retire. `lint change` over the one file; a machine-readable schema for the contract, with examples validated in CI; `preflight` (cited paths, versions and gates exist; cited commands run under the command policy; changed literals searched); writes under T1's write transaction; the identifiers `VFACT-` and `RFIND-`, allocated by the tool against the register of T0, with two digits and a step written `PH-01-S02` (decisions 44 to 46); a creation carries no durable identifier and returns one mapping, and an update names an existing identifier (decision 66); the names of decision 49; `contract set` prints the form when it gets no file; `--from-file` takes one item or a list for `contract add` (decision 51); an optional `executor` on a phase, and proposals of the preflight for `docs:` (decision 55); `contract show`, which renders the contract, and the tool-written files marked `-diff` and `linguist-generated` (decision 52). No `contextFor` until the bundle fetch rate asks for it (decision 56). The generated plugin is regenerated and the tool inventory updated; the per-agent memory map gains the rows of the contract author and the acceptance author. The interim rule for a light card, until T4: the PM writes it only when the ticket carries a typed block or a complete diagnosis and the change is expected to fit one phase; otherwise the contract author writes. Migration (decision 40): a new version reads every shape the previous one wrote and writes only the current one; the contract is the only new shape; the files of a change in flight stay until it lands; a migration refuses to drop content; the compatibility reader goes when no open change uses the earlier files (Q29) | Three documents become one a fraction of the size; the mechanical half of readiness failures is caught before any reader | T0 (#441), T1 (#434) | Artifact lines per change fall by at least half |
| T3 (#436) | Read by bundle, state from events, handovers | One ticket, in this order, with a signal for each part. (1) Bundles: `context bundle` per role and phase over the contract, with a `missing` list; signal: a role's question is answered without a whole-file read. (2) The PM brief as state plus typed open items, and `step done` as an event over a stable ID; signal: no step state is hand-edited. (3) The handover, drafted by the tool and confirmed by the coder; signal: a fresh coder continues from it on every phased change. (4) The commit subject and body from the phase; signal: every commit subject on a change branch is derived. (5) The life cycle of a finding: five statuses, the route by category, `review finding accept`, and a definition of done that requires every finding to be `closed`, `withdrawn` or `accepted` (decision 50); signal: no finding is open at merge. (6) `state apply`, one transaction for a list of operations (decision 51); signal: ten findings and a remediation step are one commit. No command is interactive, and every write prints the state and the next allowed command. A reviewer outside a lane gets its bundle with `--ref` (decision 52). The preflight runs again at admission to delivery (decision 54). The `workflow` family (`status`, `next`, `reopen`) takes the lifecycle commands from the `phase` family, through a superseding decision record and a code change (decision 60); the per-agent memory map gains the row of the pre-code reader. Read telemetry is host-local | Agents stop reading whole files; the PM stops reading the ledger; a fresh coder continues from a handover | T2 (#435) | Read amplification of 5 times the artifact size or less |
| T4 (#437) | Classification and earned rounds | The surface map (path patterns per flag, per repository), read from the merge base, in the lane and in CI. Flags scripted in part: the tool proposes them by path, by history and by a coverage run, at intake, when the contract is validated, at review and before merge; the PM confirms, and a removed flag carries a reason. Typed findings with a category and a materiality; `review rounds allowed`; escalation on category and materiality. In the light shape the coder is the first reader, in place of the readiness session. The reader prompts (reproduce, mutate); mutation as a tool command. The second reviewer seat in round one runs only for `security`, and in a different model class (decision 56). The generated plugin is regenerated for the reader prompts. Before the map is frozen, past diffs are replayed against draft maps and the flagged share is reported | Harness and documentation work stops paying for the heavy shape; risky work gets its add-ons; rounds with nothing to find disappear | T2, T3 | Zero review rounds that follow a round without a material finding |
| T5 (#438) | Verification evidence | Obligations name the observable and the predicate. Legs: the base leg on the merge-base tree with the change's test files added, once per change for the acceptance obligations, and the candidate leg; red kinds; a waiver as an audited event with an expiry. The watchlist of an obligation; the mutation command and the removal check per obligation; the definition of done reads statuses and shows a base leg that could not be attempted. Acceptance tests first by the acceptance author for `security` and `data`. Cited commands run only under the command policy. The evidence vault (decisions 57, 67 and 68): host-level under the configured state root, beside the telemetry, identified by repository, qualified change, attempt and content hash, so it survives a rename, a rebase and a deleted worktree; `evidence put`, `show`, `get`, `list` and `keep`; 90 days after closeout, 10 MB per body and 200 MB per change, with `keep` pinning a reference, and a missing body never shown as a passing proof; the producer, the commit and tree, and an environment fingerprint on every record, so a stale result can be told from a fresh one; a record says whether it is claimed, tool-observed or independently verified | A test that passes without the fix, and a gate that reports green while running nothing, are caught before merge | T1, T2, T4 | Every criterion has a recorded run on the merge candidate: 100 percent |
| T6 (#439) | Paths: the conflict verdict and the locks | Five ordered parts, each with a signal. (1) A shipped table of path patterns gives each declared path a lock class, `hard` or `soft`; a contract inherits the class, may escalate a soft path to hard with a stated reason and never demotes a hard one. (2) The compiled scope of a work item: the paths its phases declare, as one list. (3) `contract conflicts <ref> <ref>` on the compiled scopes of two contracts: a verdict, its class and the order (decision 53); at admission to delivery and again before the pull request; pairwise for every ready change in the queue, and shown in the PM brief. (4) Hard is exclusive: a lane is not admitted while a live lane holds a hard lock on a path in its scope. (5) The commit primitive refuses a hard-locked path with a typed blocker and records a soft overlap; an out-of-scope write is a scope finding. The ticket absorbs #405, closed on 2026-11-29 | The scheduler gets a real input before any code exists, and two lanes are told apart on their paths | T2 (#435) | Conflict predictions checked against what actually collided: at least 80 percent right; a commit that touches a hard-locked path of a live lane is refused: 100 percent |
| T7 (#442) | Paths: the audit | `retro conflicts`: the verdict of T6 against what actually collided, per landed change, as a learning signal for the surface map and the path suggestions | Retrospectives get the misprediction rate | T6 (#439) | Every landed change that carries a verdict gets an audit: 100 percent |
| T8 (#443) | Evidence vault: archive, export and video | Archive and unpack the evidence of a change as one package with its metadata; export to another place; video as a kind of evidence (decision 57) | Evidence can be kept cheaply for long, and moved when it is needed | T5 (#438) | An unpacked change restores its evidence byte for byte: 100 percent |

T6, T7 and T8 can be parked without loss to the others.

T2 departs from two rules of section 08, and the departure is recorded. The first is one
process change at a time: T2 changes what agents write and installs one author. The readiness
gate and the reviewer keep running, on the one contract, so no check is lost while the process
changes. The second is that no schema ships without the bundle command: the contract's schema
ships in T2 and the bundles in T3. One small file is read whole until T3, which is already a
read win against three documents, and T3 follows immediately.

## Why this order

- **T0 before T1.** Every typed write allocates identifiers against the register. Without it the
  first slice would hard-code rules the catalog states.
- **T1 first among the write tickets.** It removes a failure that exists today, and it turns every later question
  ("was that worth it?") into one that data can answer.
- **T5 after T4.** The flags of T4 invoke the acceptance author, so T5 depends on T1, T2 and
  T4.
- **The pilot** runs across T1 to T5, on at least one change of each shape, then on the next
  ten to twenty changes, with a retrospective after each (Q27, Q28). It meets the gate of
  decision 69 after T4: three real changes per shape, measured against the medians of the study.
  The stop rule is settled: simplify before T5 when a light change needs more turns than today's
  lite path, or when tokens per change do not fall by a third. A failed gate triggers a bounded
  simplification or fix inside the pack; it never waives a check and never opens another broad
  design review.

## Every prefix keeps today's checks

Each cell says whether a check of today's lifecycle is present or replaced, and by what.
"Same" means the same as the cell on its left.

| Today's check | T1 | T1 and T2 | T1 to T3 | T1 to T4 | T1 to T5 | T1 to T6 |
|---|---|---|---|---|---|---|
| Scope clarification | Present | Present; the intake records the diagnosis as verified facts | Same | Same; the tool proposes the flags and the PM confirms | Same | Same |
| Specification | Present | Replaced by: the contract's goal, criteria, verified facts and decisions, written by the contract author | Same | Same | Same | Same |
| Test planning | Present | Replaced by: the contract's proofs section, written by the contract author | Same | Same (the proofs section); the flags exist from T4, and the acceptance author they invoke arrives with T5 | Replaced by: the proofs section, plus acceptance tests written first by the acceptance author for `security` and `data` | Same |
| Delivery planning | Present | Replaced by: the contract's Work section (phases, steps, paths, verify commands), written by the contract author | Same | Same | Same | Same |
| The readiness gate | Present | Present, on the contract, after the preflight | Present, reading a bundle | Replaced by: the preflight and the coder as first reader for a light change; the pre-code reader for a flagged or phased change | Same | Same |
| The independent review | Present | Present, against the contract | Same; every finding has a status and a route by category | Same; a further round is earned only by a material finding | Same; mutation through the tool command | Same |
| The quality gates | Present | Present | Same | Same | Same | Same |
| The definition of done | Present | Present, against the contract's criteria and phases | Same; every finding is `closed`, `withdrawn` or `accepted` | Same | Same; it reads obligation statuses and shows a base leg that could not be attempted | Same |
| The pull request | Present | Present; the tool-written files are collapsed in the diff, and the contract is rendered by `contract show` | Same | Same | Same | Same |
| Provenance | Present | Present; the contract is written only by the tool, each write bound to a session and a role | Same | Same | Same | Same |
| Reconciliation of current-truth documents | Present | Present; the contract's `docs:` says whether it applies, and the preflight proposes its candidates | Same; a phase may name the doc-syncer as its executor | Same | Same | Same |
| Continuity between phases | Present | Present, through the typed open items and the event log | Present; the handover between phases, drafted by the tool | Same | Same | Same |
| Parallel lanes | Present, as one lane per repository | Present | Present | Present | Present | Present, and stronger: the conflict verdict on the declared paths, at admission and before the pull request |
| The evidence that tests ran | Present | Present | Same | Same | Present, and stronger: a recorded run per obligation on both legs | Same |

No cell is absent. The one session a prefix gives up is the readiness session of a light
change at T4; the preflight and the coder as first reader replace it (decision 35).

## The size of the levers

The classification lever is small: reclassifying small changes is worth about five percent of
total delivery minutes. The figure is derived in the critique record
(`REVIEW-2026-11-28-critique-grid.md`, CG-16) from the medians of `18-delivery-study.md`,
which holds no such figure of its own. The levers in artifact volume, the read path
and rounds are larger, and none of the three is sized: the study recorded tokens in no ledger,
and the add-ons of the flags were never measured. T1 measures. Once it has measured ten
changes, T2 to T5 are re-sized from what it shows.

## If fewer tickets are wanted

The nine collapse to four without losing the "valuable alone" property: identifiers (T0), write (T1
and T2), read (T3), shape and proof (T4 and T5). T6, T7 and T8 stay optional. One ticket for
everything is possible but not recommended: it would change the write path, the read path and the
process in a single review.

## Delivery handoff

The baseline for the delivery conversation, and nothing here waits for an owner answer.

The order of record of every pending ticket of M3 to M7 is
`../../oss-tooling/delivery-master-plan.md` (second edition, 2026-12-18): of this epic, #439 is
the first ticket of its line A, and #442 and #443 are in its pool.

- **One ticket, one pull request:** T0 #441, T1 #434, T2 #435, T3 #436, T4 #437, then the pilot,
  then T5 #438. T6 #439 after T2; T7 #442 after T6; T8 #443 after T5. T6 to T8 are separable and
  optional.
- **The pilot** is the gate of decision 69 after T4, with the stop rule settled there: three real
  changes per shape against the study's medians, and a bounded simplification or fix when it
  fails. The pilot never waives a check and never opens another broad design review.
- **What does not change:** the migration reads every earlier shape and drops no content, the
  review stays independent, and every quality gate of today still runs. A per-ticket departure is
  recorded where it is taken, as T2's two are above.
- **Two prerequisites are carried by a ticket, not assumed:** #408 lands before T0, and T3 carries
  the superseding decision record and the code change that the locked `phase` name requires
  (ODR-0003 C-6). No document here claims the current family was renamed.
- **Readiness is verified, not asserted:** before the first lane, the delivery conversation checks
  the live CI, pull-request and lifecycle state, and reads #445 and the open prerequisites then.
  This document makes no claim about their state at the time of delivery. The sequencing notes of
  #407 and #391 stand as recorded, and #405 is absorbed by T6. The order of record of every
  pending ticket of M3 to M7, with its kickoff and resume prompt, is
  `../../oss-tooling/delivery-master-plan.md` (second edition, 2026-12-18), which places the
  open tickets of this epic.
- **Tracker placement is settled:** the epic and its nine tickets are in M6, Efficient change
  delivery. The delivery conversation verifies their sequencing and readiness live before
  starting the first lane.
- **Refinements after observation** go through one superseding decision each. The dated answers in
  `09-open-points.md` are not rewritten.
