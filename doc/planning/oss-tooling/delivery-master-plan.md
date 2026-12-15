# Delivery master plan: every pending ticket of M3 to M6

Status: **Confirmed for delivery** (2026-11-29, on the owner's answers of that day). This file is
the order of record for every lane until the pending tickets of M3, M4, M5 and M6 are delivered,
or parked with a recorded reason under section 10. It supersedes every earlier local order for
the tickets it lists.

## The owner's decisions this plan applies (2026-11-29)

- `main-tools` stays the integration branch. Every ticket lands there through a pull request.
- The structured change artifacts epic (#440, milestone M6) comes first: it changes the artifacts
  that many later tickets build on.
- #439, the conflict verdict, absorbs #405, the scope locks. #405 is closed as consumed.
- The credentials chain and the daemon chain (the former wave 3) run beside the epic only where
  they touch none of its files; otherwise they wait.
- A ticket the epic supersedes is closed with the replacing ticket named: #154 (T4), #113 (T1),
  #91 (T2) and #140 (T0).
- Details are tuned after observed use. A change to this plan is one dated amendment (section 10).

## 1. How a lane runs

- **One ticket, one branch from `main-tools`, one pull request, one squash merge.** The merge goes
  through the tool's `merge` after the PM's finalization. Then closeout, the installed tool
  at the tip, and the next ticket.
- **Two lanes at most on this host**, one per line below. Line A has priority when the provider
  budget allows only one.
- **A ticket is delivered with the process of its time.** Before T2 lands, today's lifecycle and
  its three documents. From T2, the contract; the interim rule for a light card is in the row T2
  of `../concepts/structured-change-artifacts/17-roadmap.md`. From T4, the tool classifies the
  change and the shape decides the sessions.
- **Nothing merges before #445.** The base is red at `2e00eb268`; its own failing tests fail every
  pull request's test job until #445 lands.
- **A blocker the CEO can resolve, the CEO resolves and records.** A question that is the owner's
  goes to him through the channel the workspace rules name, with a recommendation and a default,
  and delivery continues on the default.
- **The standing rules of the host apply** (the peak window, the seat policy, the upgrade after a
  merge, one delivery at a time per repository). They are not restated here.

## 2. Gate 0: read before the first lane

Each line is evidence the delivery conversation reads live and records, not a fact this file
asserts for the future.

| Check | Evidence to read |
|---|---|
| The concept is on `main-tools` | pull request #433 merged; `doc/planning/concepts/structured-change-artifacts/` on the tip |
| This plan is on `main-tools` | this file on the tip |
| The base is red or green | the latest run of `main-tools`; issue #445 |
| The rename has landed or not | issue #408 and the tip |
| No lane is in flight | `scripts/deliver-ticket.sh --status`, `scripts/ceo-loop.sh --status`, `git worktree list` |
| The installed product is at the tip | the upgrade wrapper of the workspace; the binary's version against `main-tools` |
| The epic is in its milestone | #440 and #434 to #443 carry `M6: Efficient change delivery` |

If #445 is open, it is lane A's first ticket and nothing else merges before it.

## 3. Line A: the axe (one lane, strictly in this order)

Line A edits the lifecycle core. Nothing else runs on that surface while it does.

| Order | Ticket | Milestone | After | What lands |
|---|---|---|---|---|
| A1 | #445 `main-tools` green again | none | nothing | the base's two failing tests |
| A2 | #408 the rename to the product vocabulary | M4 | A1 | one vocabulary in code, prompts and guides; it conflicts with any lane in flight, so only #419 may run beside it |
| A3 | #441 T0 identifiers: the register and the lint | M6 | A2 | the register every later write allocates against |
| A4 | #434 T1 typed working state and cost | M6 | A3 | typed open items, the write transaction, the cost record, the event kinds |
| A5 | #435 T2 one contract, lint and preflight | M6 | A4 and B4 (#418) | the contract and its author, the lint, the preflight, the create and update of items |
| A6 | #436 T3 read by bundle, state from events, handovers | M6 | A5 | bundles, the brief, the handover, the finding life cycle, `state apply`, the `workflow` family |
| A7 | #437 T4 classification and earned rounds | M6 | A6 and B6 (#422) | flags by surface, three shapes, rounds earned by a material finding |
| A8 | the pilot (section 7) | none | A7 | nine real changes measured; the gate of decision 69 |
| A9 | #438 T5 verification evidence | M6 | A8 passes | the two legs, the vault, the trust levels |
| A10 | #439 T6 paths: the conflict verdict and the locks | M6 | A9 | the verdict, the lock classes, the fence at admission and in the commit primitive (it absorbs #405) |
| A11 | #367 queues and parallel products | M4 | A10 | product-scoped queues; the stored readiness verdict and the order |
| A12 | #407 planning ahead | M4 | A11 | the horizon per repository; the freshness check on the contract |
| A13 | #351 the agent prompts on the tool's commands | M4 | A9, A12, B4 | the prompts call the final command families |
| A14 | #352 dogfood and thin wrappers | M4 | A13 | delivery through the tool alone, proven on real tickets |
| A15 | the M4 exit review, then the handover | none | A14 | each exit criterion evidenced; `dispatch handover <repo>` once its gate reads eligible, a reversible act the CEO authorizes and records |

Two orders in this line are the CEO's, set under delegated authority and reversible by an
amendment: T2 after #418, so the prompts T2 to T4 edit are already in the harness's current file
format; and T4 after #422, because the second reviewer seat of T4 needs a seat bound to a model.

## 4. Line B: companions (one lane, first available in this order)

Line B takes the first ticket whose prerequisites are merged and whose surface is clear of the
ticket in flight in line A (section 5). The groups are in priority order: a later group is
eligible only when no ticket of an earlier group is available.

### Group 1: available before T2 lands

| Order | Ticket | Milestone | After | Note |
|---|---|---|---|---|
| B1 | #419 the provider watches read the live APIs | M4 | started beside #445 or #408; merges after #445 | its files carry none of the renamed identifiers |
| B2 | #424 the gate battery in a fraction of the time | M4 | #445 | every later lane waits on this battery |
| B3 | #423 TC-RELEASE-001 fails a change that edits `packages/` before a release | M4 | #445 | small |
| B4 | #418 the definitions in the harness's current file format | M4 | #408 | must land before T2 starts |
| B5 | #427 a lane reads and searches only inside its checkout | M4 | #408 | safety |
| B6 | #422 each seat on the model its profile binds | M4 | #408 | must land before T4 starts |
| B7 | #415 one command installs the tool and its definitions | M4 | #418 | |
| B8 | #337 the GitLab code-host adapter | M3 | #445 | the merge request's description comes from the same port as the pull request's |
| B9 | #382 peak windows express the weekday-only directive | M4 | #419 | |
| B10 | #375 provider migration robustness on real legacy inputs | M4 | #419 | |
| B11 | #426 a resume of a finished lane reports the right result | M4 | #408 | |
| B12 | #410 a tracker command reports `provider.payload.invalid` | M4 | #408 | small |

### Group 2: after T1 or T3

| Order | Ticket | Milestone | After | What the epic changes in it |
|---|---|---|---|---|
| B13 | #378 spend reconciliation | M4 | T1 | its command takes a name beside `spend change`, in the `spend` family |
| B14 | #360 the question inbox | M5 | T1 | it reads the typed open items; no second store of questions |
| B15 | #361 the socket for external observers | M5 | T1 | its projections read the cost record and the typed open items |
| B16 | #368 the history and statistics export | M4 | T1, T3 | it adds the cost record and the events of the capsule; a phase is named by state and step |
| B17 | #336 the Jira backlog adapter | M3 | T3 | the lifecycle mapping follows the `workflow` family and the sync table of the pack |
| B18 | #340 the `integrations` block | M3 | #336, #337 | |
| B19 | #420 admission follows quota | M4 | #419, T3 | admission runs the preflight again (decision 54) |
| B20 | #421 a lane survives a provider that runs out | M4 | #420 | |
| B21 | #414 the seats in the committed policy | M4 | #422 | the owner's seat choices; the table gains no role here |
| B22 | #391 a lifecycle profile for config-only changes | M4 | T3 | a declared profile is a workflow template of the pack (decision 2.3), not a second mechanism |

### Group 3: the rest of the epic, as soon as its prerequisite is met

| Order | Ticket | Milestone | After | Note |
|---|---|---|---|---|
| B23 | #443 T8 the vault: archive, export and video | M6 | T5 | |
| B24 | #442 T7 the audit of conflict predictions | M6 | T6, and three landed changes that carry a verdict | |

### Group 4: the chains (strictly serial inside a chain)

| Order | Ticket | Milestone | After | Note |
|---|---|---|---|---|
| B25 | #396 credential layers | M4 | no ticket of line A on the configuration surface | chain A |
| B26 | #397 the credential store and the `auth` family | M4 | #396 | chain A; its decision record lands with its code |
| B27 | #399 named credential profiles and product binding | M4 | #397 | chain A |
| B28 | #398 the doctor derives the required credentials | M4 | #399 | chain A |
| B29 | #401 products import | M4 | #398, #340 | chain A |
| B30 | #400 product membership by tracker group | M3 | #401 | chain A |
| B31 | #402 a tracked repository-local overlay is refused | M4 | beside chain A | |
| B32 | #417 a stop of the daemon leaves in-flight lanes running | M4 | #421, T3 | chain B; the reference host carries a local drop-in until it lands |
| B33 | #395 the production daemon runs resident | M4 | #417 | chain B |
| B34 | #393 one daemon per worker across all products | M4 | #395 | chain B |

### Group 5: M5

| Order | Ticket | Milestone | After | Note |
|---|---|---|---|---|
| B35 | #358 runner identity and execution topology | M5 | none stated | |
| B36 | #359 the artifact reference model: binaries out of Git | M5 | none stated | |

## 5. The surface check

Before a line-B ticket starts, the CEO compares its declared paths (its plan's scope before T2,
its contract's Work section from T2) with those of the ticket in flight in line A. A line-B
ticket may not edit the lifecycle core: the state fold and the write transaction, the command
families `contract`, `state`, `workflow`, `step`, `brief`, `blockers` and `decisions`, the prompts
of `pm`, `coder`, `reviewer` and the contract author, and the change-lifecycle guide. A ticket that
would edit one of them waits for the line-A ticket in flight to land. The comparison and its
result are recorded on the ticket before the dispatch.

## 6. What the epic changes in the other tickets

A ticket's body keeps the words of its day. This table is the correction the brief of each ticket
carries; a comment on the ticket repeats it.

| Ticket | The correction | Applied from |
|---|---|---|
| #405 | closed: its seven rules are the ordered parts of #439 | T6 |
| #407 | planning ahead produces the contract, written in one pass by one author; the freshness check is the preflight that runs again at admission; after T6 | T6 |
| #391 | a declared lifecycle profile is a workflow template; no profile outside the template | T3 |
| #367 | the queue consumes the conflict verdict of T6; the brief is `brief change` | T6 |
| #351, #352 | the prompts call the final families: `contract`, `state`, `spend`, `workflow`, `step`, `brief`, `blockers`, `decisions`, `review`, `obligation`, `lint`, `preflight`, `evidence`, `context`, `retro` | T5 and #407 |
| #368 | the export adds the cost record of `measurement-baseline.yaml` and the events of the capsule | T1 and T3 |
| #360, #361 | questions are typed open items; the cost record is the source of spend | T1 |
| #378 | a name beside `spend change` in the `spend` family | T1 |
| #336, #340 | the lifecycle mapping follows the `workflow` family and the sync table of `12-deterministic-core.md` | T3 |
| #337 | the merge request's description is the rendered contract, as the pull request's is | T2 |
| #422, #414 | the seat table gains the roles the epic installs: the contract author, the pre-code reader, the acceptance author | T2 and T4 |
| #420, #421 | admission runs the preflight again before a lane is admitted | T3 |
| #418 | it lands before T2, so the prompts T2 to T4 edit are already in the current format | now |
| #154, #113, #91, #140 | closed as superseded by T4, T1, T2 and T0 | closed |

Every ticket delivered from T2 on is itself delivered through the contract.

## 7. The pilot between T4 and T5

No change has run under the design. After T4 lands, the next nine real changes are the pilot:
three per shape as the tool classifies them, drawn from the next tickets of this plan. The CEO
measures them with the cost record of T1, on tokens per change, turns per change and the bundle
fetch rate, against the medians of `../concepts/structured-change-artifacts/18-delivery-study.md`.

The gate (decision 69): simplify before T5 when a light change needs more turns than today's lite
path, or when tokens per change do not fall by a third. A failed gate is one bounded fix ticket
before T5; it never waives a check and never opens another design review. If a shape has fewer
than three real changes to draw, the pilot waits for them or the CEO records a deviation in
section 10. If two lanes collide on a path during the pilot, T6 is pulled ahead of T5, by an
amendment.

## 8. What is not a lane

- **#342, the M3 delivery questions.** The owner answers in comments when he wants; it blocks
  nothing.
- **The M4 exit review and the handover** (A15) are a review and one reversible act, not a ticket.

## 9. Status

The tracker is the live status: a merged ticket is closed. This table is reconciled at the
checkpoints below, by the CEO, in one documentation pull request per checkpoint, with the evidence
read for each line.

| Checkpoint | When | Evidence recorded |
|---|---|---|
| Gate 0 | before the first lane | pending |
| After #445 | A1 merged | pending |
| After T2 | A5 merged | pending |
| After the pilot | the gate of decision 69 decided | pending |
| After T5 | A9 merged | pending |
| End of line A | A15 | pending |
| End of line B | the last available ticket of each group merged or parked | pending |

## 10. Amendments

Append only. An amendment names what it changes, why, and who authorized it.

- 2026-11-29: the plan is written by the CEO on the owner's answers of that day. CEO-agent
  authorized under user-delegated autonomous authority.
- 2026-12-07: **prep waves and scoped delivery.** Prep-only lanes run in parallel (up to four),
  taking tickets from clarify through DoR, stopping at READY, committing their artifacts, and
  not delivering, syncing or opening a PR; delivery batches changes with disjoint declared
  scopes (section 5), while line-A delivery stays serial. This amends the two-lane sentence of
  section 1. The lane cap is the operator overlay's `lane.max-concurrent-lanes` (4 at adoption).
  The owner owns the provider budget and tops it up; the 5 USD floor is not a lane limiter and
  only a provider failure stops a lane. Weekday peak windows still apply. Why: the owner
  instructed the CEO on 2026-12-07 to maximize parallel delivery where technically feasible;
  the structured contract makes declared-scope batching possible. Authorized by the owner;
  CEO-agent authorized under user-delegated autonomous authority (CEO-D-201).
- 2026-12-07: **prompt adoption is part of command delivery.** Adopting a delivered command
  into the prompts agents are expected to use is part of delivering it, not deferred cleanup.
  For each affected command: identify agent and command-wrapper consumers; `@toolsmith` updates
  the prompts against the actual candidate grammar, production wiring, output fields and error
  behavior; add the prompt work, affected files and validation to the change contract; remove
  contradictory instructions and retired command calls across all consumers; regenerate the
  Claude plugin from the canonical `.opencode` sources; verify prompt conformance, help
  coverage and the composed agent-to-command path; ship the compatible binary and definitions
  together through the established merge and install process; and confirm installed-revision
  parity before admitting subsequent work, never assuming a running session reloaded its
  prompt. Apply incrementally to GH-436 (bundles, workflow and step state, handovers,
  supported batch operations), GH-437 (classification and earned review rounds), GH-438
  (obligation verification and evidence commands), GH-407 (preparation scheduling and
  freshness behavior) and GH-351 (remaining broad native-engine orchestration). Guardrails: do
  not require commands merely because they appear in the concept or help — verify production
  wiring; preserve independent review, required gates, evidence and authority boundaries; keep
  prompts concise and current-state-only; no prompt-only workaround for a runtime defect; no
  efficiency claim from missing telemetry; do not hot-edit globally installed definitions
  while lanes are running. Why: the owner's 2026-12-07 instruction after the toolsmith
  handoff reviewed the prompt-adoption gap. Authorized by the owner; CEO-agent authorized
  under user-delegated autonomous authority (CEO-D-203).

## 11. Kickoff and resume prompt

The prompt the owner gives the delivery conversation. It is complete on its own.

```text
You are the CEO agent in autonomous mode for the open-source product. Deliver the pending
tickets of M3 to M6 in the order of doc/planning/oss-tooling/delivery-master-plan.md, on
main-tools. That file is the order of record. Read it first: the owner's decisions, sections 1
to 7, then section 9. Then read the standing rules of this workspace; they apply and the plan
does not restate them.

Start:
1. Run gate 0 (section 2). Record the evidence you read for each line, and reconcile the
   checkpoint table of section 9.
2. If #445 is open, deliver it first and alone in line A. Nothing merges before it.
3. Then take the first ready ticket of line A, and the first available ticket of line B after
   the surface check of section 5.

On every ticket:
- One ticket, one branch from main-tools, one pull request, one squash merge through the
  product's merge after the PM's finalization; then closeout, the installed product at the tip,
  and the next ticket.
- The ticket's brief carries the correction of section 6 where its row has one.
- A blocker you can resolve, you resolve and record. A question that is the owner's goes to him
  through the channel the workspace rules name, with a recommendation and a default, and you
  continue on the default.
- Never two lanes on one surface. Never dispatch a ticket whose prerequisites are not merged.
  Never start a lane inside the peak window. One lane only when the provider budget says so, and
  then line A.
- A change to the order is one dated amendment in section 10, in the next checkpoint's
  documentation pull request.

Resume after any interruption:
- Read section 9 and section 10 of the plan, then the live state of every lane
  (scripts/deliver-ticket.sh --status, scripts/ceo-loop.sh --status, the branches and worktrees).
- Finish what is in flight before you start anything.
- Continue at the first ready ticket of line A and the first available ticket of line B.

Stop when every ticket of the plan is merged or parked with a recorded reason; then write the
durable stop signal.
```
