# Delivery master plan: the order of record for every pending ticket of M3 to M7

Status: **Order of record from its merge** (third edition, 2026-12-20). It is written on the owner's direction
of that day: the backlog is ordered so that what shortens every later lane comes first, the lane count rises to
15 as the measured limits allow, and the measure is the wall clock of the whole backlog. It replaces the first
edition (2026-11-29, amended 2026-12-07): its 25 closed tickets (20 delivered, 5 closed as consumed or
superseded by another ticket), its red-base rule, its gate 0 and its pilot section are removed, and its 31 open
tickets are ordered again below. The CEO's proposals under the delegated authority, in force until the owner
changes them by amendment, are: the lane ladder of section 4 with its one question to the owner before the last
rung; the surface rule of section 7; the end of preparation-only lanes (section 3); the two deferrals and the
triage of section 9, with the question of the pilot's verdict. A change to this order is one dated amendment
(section 11).

## The plan in ten lines

1. The measure is landings a day. The target is 10 to 30. The 24 hours to 2026-12-18 landed 2 pull requests
   with ten lanes; the 24 hours of 2026-12-14 and 15 landed 9.
2. The lane cap is not the limit. Eight bounds are (section 5). Four are removed first: the gate battery and the
   state layer from the first day, then landing, then the provider quota.
3. Stream 1 (every later lane cheaper: 12 tickets, two landed on the day of writing) and stream 2 (the state
   store, milestone M7, the longest chain of the backlog: 5 tickets are filed and the rest in batches) have a
   lane from the first day. Stream 3 (landing and admission, 9 tickets) has one from rung 4.
4. Everything else is four serial lines (20 tickets) and a pool (28 tickets) taken by one rule.
5. The lane count rises in rungs: 2, 4, 8, 15. A rung opens when its checks have held for 24 hours (seven days
   for the last rung) and its tickets have landed. One failed check lowers the lane count by one rung the same day.
6. The product switches its own delivery to the new store when the cutover's prerequisites have landed. The
   switch does not change the open rung.
7. Line A, the lifecycle core and the trackers its queue ticket needs, keeps the first edition's order from the
   paths and locks on.
8. A ticket whose body names a dependency that is closed is deliverable, and its brief says so.
9. The operator's standing rules for the host apply (section 3); they are not restated here.
10. Every change to the order, to a rung and to a deferral is one dated amendment with its readings.

## 1. The owner's decisions this plan applies

- **2026-11-29, kept.** `main-tools` stays the integration branch; every ticket lands there through a pull
  request. A blocker the CEO can resolve, the CEO resolves and records. A question that is the owner's goes to
  him with a recommendation and a default, and delivery continues on the default. Details are tuned after
  observed use. Two decisions of that day are superseded by the ladder of section 4: that the structured change
  artifacts epic comes first, and that line A has priority when the provider budget allows only one lane.
- **2026-12-07, kept in part.** A lane whose ticket fails its readiness round stops at the Definition of Ready
  and commits its artifacts. Delivery batches changes whose declared paths are disjoint; no lane is
  dispatched as preparation alone under this edition (section 3), and the surface rule of section 7 widens
  the disjoint rule, both proposals of the status line put to the owner on 2026-12-18. Adopting a delivered
  command into the prompts agents are expected to use is part of delivering that command, not later cleanup.
  The full text of both amendments of that day is in section 11.
- **2026-12-16.** Up to 15 lanes on the reference host where scope allows without conflicts; the peak pause
  stands.
- **2026-12-18.** The backlog is ordered so that what shortens every later lane comes first, and the wall clock
  of the whole backlog is minimised. The read model of delivery state moves to one store per worker, owned by one
  daemon, with thin clients; the derived record of each change is kept in git; the lane supervisors merge into
  that daemon (milestone M7). GH-594 lands first as interim relief; GH-572, GH-575 and GH-577 are superseded
  and closed.
- **2026-12-19.** The 2026-12-19 retrospective re-ranks the order on its three measures; the ten
  bottleneck-fix items of that day stand ahead of the existing M6 order, the lane count stays at six
  until GH-582 lands, and tickets that share a declared path run one after the other (GH-585 after
  GH-611; GH-596 after GH-582).

## 2. The measure: landings a day, and where the day goes

The tracker is the count: pull requests merged a day. The retrospective of each day reads where the time went.
The table is the reading that set this order: the 24 hours from 2026-12-17T05:45Z to 2026-12-18T05:45Z on the
reference host, with ten lanes.

| Where the day went | Reading |
|---|---|
| Landed | 2 pull requests, against a target of 10 to 30 a day |
| Lane clock | 164.2 lane-hours: 42.2 h active, 41.4 h parked in the peak windows, 54.4 h waiting on a command the lane itself started, 26.2 h stopped and waiting for a resume |
| Gate battery | 38.2 h of gate command time in 113 calls; 21 of 22 outcomes failed (12 on the 60-minute aggregate timeout); 24.3 lane-hours stopped behind those failures |
| `step done` | 82 calls, median 4.5 minutes, 9.3 h |
| `preflight` | 66 calls, median 2.9 minutes, 7.6 h; the specification's KPI is 60 s at p95, counted without the time of the commands it cites |
| State reads | `workflow status`, `brief change`, `workflow next` and `workflow reopen`: 401 calls, 2.09 h. 87 to 90% of a `workflow status` or `brief change` call is spent in two whole-store materialisations; about 0.9 GiB a call |
| State contention | 48 lock refusals (25 on `commit`), 6 lease conflicts, 5 torn-store hits |
| Landing | a median of 95 minutes from pull request open to merge (2 readings); a CI run of about 28 minutes (median of the six most recent merged pull requests) to 41 (median over 23 merged pull requests of 2026-12-13 to 16, GH-573) |
| Host | 16 processors and 62.7 GiB: CPU at 70% or more in 46 of 142 ten-minute intervals; disk and memory never short |
| Provider | the plan's weekly quota went from 34% to 84% in one day and was exhausted for 22 hours |

Two readings from other days complete it. Nine pull requests landed in the 24 hours of 2026-12-14 and 15, behind
them 12 hand-run re-sync and landing sessions of 1,093 turns, with 1.5 to 3.7 hours from pull request to merge
(GH-541). With one CI run per landing about 22 landings fit in 17 hours, even with an instant merge decision
(GH-573). The streams of section 6 name the reading each moves, where one exists: the discovery tickets of the
state store are the head of its chain and move none by themselves.

The retrospective of 2026-12-19 reads 29 hours with 14 lanes. Three measures set the order:

| Where the day went | 2026-12-19 | Target |
|---|---|---|
| Stop hours without an owner gate | 35.0 | under 10 |
| Lock answers | 980 | under 150 |
| Missed recorded runs | 13 of 22 | under 1 in 4 |

The order is re-ranked on those metrics. The table above of 2026-12-17 and 18 stays the earlier reading.

## 3. How a lane runs

- **One ticket, one branch from `main-tools`, one pull request, one squash merge.** The merge goes through the
  tool's `merge` after the PM's finalization. Then closeout, the installed tool at the tip, and the next ticket.
- **A ticket is delivered with the process of its time:** the contract, and the shape the tool classifies.
- **Before the first lane, and after any pause, the CEO reads:** the latest run of `main-tools` is green; which
  lanes are in flight and which tickets hold an open pull request; the installed tool is at the tip; this plan
  is on the tip.
- **A ticket's dependencies are read on the tracker before its dispatch.** Where the body says it waits for a
  ticket that is closed, it is deliverable and its brief says so. A body that names a milestone step instead of
  a ticket is read against the milestone's backlog document.
- **A blocker the CEO can resolve, the CEO resolves and records.** A question that is the owner's goes to him
  with a recommendation and a default, and delivery continues on the default.
- **The allowance table of section 6.1 is the limit on lanes, and the rung is held by the CEO's dispatch and
  resume decisions.** The engine admits a lane whose declared paths are disjoint from every live lane's at any
  count and refuses an overlapping one at any count, where it reads both scopes (section 7); the cap in the
  operator configuration bounds a claim made without that reader and the daemon's launches per pass, so it is
  no backstop for a lane dispatched by hand. It is set to the open rung once the running count is within it,
  and never below it.
- **A slot is a lane that is running or stopped and resumable at once, and the open rung is the number of
  slots.** A lane that holds a slot counts in the allowance of its row, whatever started it. No new lane
  starts while every slot is taken, or while a lane in flight that can run waits parked or stopped; a lane
  that waits for a blocker, a reset or a holder (section 7) holds no slot and does not hold a new lane
  back. When a slot frees, it goes first to a lane that is parked or stopped, in the order below, and then
  to a new lane by the rule of section 6.1. At adoption, and after a lowering, the lanes in flight may hold
  more slots than the rung: they are not stopped; each runs to its landing or its next park, and a parked
  one takes a slot again in that order.
- **In flight** means started and not landed or closed. A lane holds no slot while it is parked or while it
  waits for its landing with an open pull request: it keeps the paths it declares under section 7 (a
  release with a park releases the engine's lease; the lane's own watch keeps it through the pause and
  resumes the lane by itself at the window end; the plan keeps the paths in both cases), and when it has to
  run again it takes the next free slot. A lane parked by its own window watch is running again at the
  window end without the CEO's act, and a dispatch of it meanwhile is refused `queue.single-flight` or
  `dispatch.resume-parked`. The order below is for a lane whose stop or park stands without a live owner
  (`dispatch status` reads it `stale`). After a peak window or a pause the CEO resumes such lanes one at a
  time: a lane holding an open pull request first, then the lane nearest its landing; the next when the one
  before has shown a session activity later than its resume and, five minutes after it, `delivering` true
  and a live `probe` in its `dispatch status`, until every lane that has to run holds a slot or the rung is
  reached; a lane refused at its resume, or stopped again inside the five minutes, is passed over, and
  takes the next free slot when it can run; the lanes past that number in the order are the lanes above the
  rung. Five minutes is the plan's own bound, and it stands for a session that has worked, not for a first
  command that has passed. This spacing stands in for GH-585 until it lands; for the lanes of the watch the
  plan has no guard against the refusals that followed the park of 2026-12-17 (six lease conflicts and five
  torn-store hits). After a pause or an interruption the lanes that hold a slot keep running. A lane
  stopped or parked on a recorded reason that has lasted a day (an owner's question, a blocked dependency)
  is closed as parked: its work stays committed on its branch and its lane is resumed when the reason has
  ended, its ticket returns to its table and is not ready until then, and its paths are released.
- **A lane stopped for a resume by prompt is resumed by the CEO** when its blocker is resolved, ahead of a new
  lane and into the next free slot. The lanes are read at every return of a lane and at least once an hour in
  the off-peak hours. Nine stops waited 26.2 lane-hours in the day of the reading; GH-596 removes most of them.
- **When several pull requests are ready they land one at a time**: first one that a ticket's After column
  waits for, then the oldest. Each landing makes every other open pull request stale (section 5), so each pays
  a sync and a CI run; the ready list is read again after each landing.
- **No lane is dispatched as preparation alone under this edition** (a proposal; it replaces the preparation
  waves of 2026-12-07). A lane takes a ticket to deliver; when its first readiness round fails it stops at the
  Definition of Ready, commits its artifacts and frees its lane.
- **A ticket that measures states the load it measured under.** One that needs a quiet host gets from the CEO a
  quiet window of at most 30 minutes. It starts when the gate batteries running at the request have ended;
  from its start no lane starts a battery, and a lane that asks for one waits. It lasts at most 30 minutes
  from its start and ends when the measurement has run, whether or not the measurement is a battery. One that
  measures under load (GH-591) runs beside the batteries.
- **The operator's standing rules for the host apply** (the peak windows, the seat policy, the upgrade of the
  installed tool after a merge) and are not restated here.

## 4. Parallel lanes: the ladder

A proposal of the CEO under the delegated authority. Each rung is a gate on measured evidence, not a date. The
CEO raises the lane count one rung when the checks of the open rung have held for 24 hours and the rung's
tickets have landed, and records the raise as an amendment with the readings. The first day at a new rung is
read in the next day's retrospective and recorded with the raise. One failed check lowers the count by one rung
the same day, with the reading recorded; it does not go below 2, because a check that fails at 2 lanes is a
ticket, not a reason to run one lane.

The readings come from the day's retrospective (command timings, gate outcomes, waits for a battery slot,
stop waits, lock, lease and torn-store counts, quota refusals, recorded review seats, minutes from pull
request to merge, host CPU, run queue and memory) and from the tracker (CI minutes, mergeability of open pull
requests). A check whose reading does not exist is not passed; a check that is counted passes at zero. A
window without a park or a resume does not read the checks on parks and resumes. Until GH-593 lands, the CEO
runs the retrospective's host sampler over each check window.

| Rung | Checks, over the 24 hours before the raise | What must have landed | State on 2026-12-18 |
|---|---|---|---|
| 2 | None: the operating point of the first two weeks of December | Nothing | Open |
| 4 | At 2 lanes: at least 2 of the last 3 battery outcomes pass, whatever the window; no lane stopped behind a gate for more than 2 hours (stop waits as the retrospective counts them, a park excluded); host CPU p90 at or under 85% and its run queue p90 under 16; no lease conflict and no torn-store refusal; at most 1 lock refusal; median `workflow status` under 5 s on the loaded host (the note below) | GH-594 and the first six tickets of stream 1 (GH-597, GH-582, GH-591, GH-596, GH-571, GH-585; GH-571 has landed) | Opens by amendment |
| 8 | At 4 lanes: the rung-4 checks; no lock refusal; median `workflow status` under 2 s and under 400 MiB a call on the loaded host (the note below); at least 16 GiB of memory free at every sample; no lane refused at admission, provisioning included; the median wait from pull request open to merge under 60 minutes (a CI run is about 28 minutes at the median); no launch refused on quota; every review round on its recorded seat | Stream 1; GH-594; the first five tickets of stream 3 (GH-573, GH-541, GH-568, GH-420, GH-421) | Opens by amendment |
| 15 | At 8 lanes, held for 7 days: the rung-8 checks; the landing check (the note below); nine or more landings a day on average over the seven days (the record of 2026-12-14 and 15), or the lanes bound elsewhere; the median wait for a battery slot under 10 minutes (the record GH-582 adds) | Stream 3; the implementation of the landing rule when the record of GH-573 chose option 1, 2 or 3 | Opens by amendment |

Six notes on the rungs.

- **The surface check is the delivered lock-class verdict (section 7).** GH-439 has landed: the `lockClasses`
  table and the same-repository verdict replace the comparison by hand, and GH-439 was not in the gate of rung 8.
- **The state reads are measured on the loaded host, which is stricter than the ticket.** The bounds of GH-594
  are a median under 2.0 s and a peak memory under 400 MiB on the idle store; rung 8 reads them on the loaded
  host. The loaded time is the retrospective's median of `workflow status`. The loaded memory is the peak
  of one `workflow status` call, measured by the CEO at the rung's lane count and recorded in the day's
  report; until that reading exists, the memory half of the check is read from GH-594's recorded idle run
  alone, and the record of the raise says which of the two it read. A loaded median at or above 2 s after
  GH-594 has landed keeps the rung shut and is one ticket of stream 1, filed the day the reading is taken
  and amended while it is open; a loaded median still at or above 2 s after it lands goes to the owner, with
  the idle reading as the default. Rung 4's 5 s is the plan's own bound; the day of the reading gave 10.8 s
  loaded and 5.6 to 6.2 s idle.
- **The landing check follows the record of GH-573**, which is the owner's choice among four options. If the
  owner has not accepted the record when the other tickets of rung 8 have landed, option 4 is the default
  for delivery and the raise is read on its check; the record still waits for the owner. A record the owner
  accepts later with option 1, 2 or 3 does not lower the open rung: its implementation joins stream 3 by
  amendment and the landing check is read on it from the day it lands. Under option 4 (no batch: one landing
  per CI run kept) the check is a median wait from pull request open to merge under 60 minutes at 8 lanes.
  Under option 1, 2 or 3 (a batch landing by the product, the platform's merge queue, stacked landings) the
  check is that one landing no longer makes every other pull request stale, and the implementation ticket,
  filed at the record's merge in M6 with priority high, joins stream 3 by amendment. The landings check
  passes also when the retrospective shows the lanes bound elsewhere (no wait on a battery, a merge or a
  lock, and host CPU p90 under 85%); both readings go to the owner with the raise.
- **At 15 lanes the two batteries GH-582 allows are the next bound:** about 34 slot-hours a day against a local
  battery of about 50 minutes at the median under load (43 in the window of GH-582's body). The landing check
  of the rung reads it; the limit of GH-582 is a configuration value.
- **The switch (section 6.3) does not change the open rung.** Its checks are read again on the new store for 24
  hours from the day of the switch, and a failed one lowers the count as above.
- **A check of rung 8 that still fails at 4 lanes when the rung's tickets have landed is one ticket of stream
  3**, filed the day the reading is taken; one that fails again after it lands goes to the owner with the last
  green reading as the default.

The provider budget is the owner's. The plan quota was used up in about a day at ten lanes; beyond it a seat
either runs on the paid profile or its lane parks until the reset, as the seat's chain says, and more lanes
spend it faster. A ceiling the owner sets parks lanes, as today.

A raise to 15 before the switch: the CEO puts it to the owner once, with the readings of the seven days at 8
lanes; the default is the raise when they are green.

## 5. What bounds parallel delivery today

| Bound | Today | Raised by |
|---|---|---|
| The gate battery | Any number of batteries can start at once; 1 of 22 outcomes passed; CPU at 72% median with 2 long test runs and 82% with 3 | GH-597, GH-582, GH-591, GH-596 |
| The state layer | Each status read rebuilds the store twice and takes about 0.9 GiB; 48 lock refusals, 6 lease conflicts and 5 torn-store hits in 24 hours at 10 lanes | GH-594, GH-585, GH-542, then M7 |
| Landing | Strict branch protection: each merge makes every other pull request stale until a sync and a new CI run; the CEO lands one at a time by hand | GH-541, GH-573, GH-568, GH-565 |
| The provider quota | One account serves every seat; the weekly plan window was used up in about a day; 8 launches were refused at zero tokens and 7 review rounds ran on a substitute | GH-420, GH-421, GH-599, GH-592 |
| Fresh lanes | A lane that started under load failed its fixed 30-second build bound | GH-571, landed on 2026-12-18 |
| Shared files | `packages/cli/src/production.ts` is in 18 of the last 30 merged pull requests, and fourteen more paths are in 7 to 14 (section 7, read at 17:32Z) | GH-439, and the surface check (section 7) |
| The host | 16 processors and 62.7 GiB; CPU is the binding resource, memory is not | A lighter battery and a lighter read path; GH-593 to read it |
| The peak windows | 7 hours of wall time per weekday are closed to lanes; parked time was 25% of the lane clock | Owner rule; unchanged |

## 6. The order

### The order of 2026-12-19

Two rules hold for this order: the lane count stays at six until GH-582 lands; tickets that share a
declared path run one after the other (GH-585 after GH-611; GH-596 after GH-582).

1. **GH-616: `step done` honours an explicit fence wait.** Measured reason: 980 `state.lock.busy`
   answers in the window, 516 on `step done`. Rule: ahead of the existing M6 order; the lane count stays
   at six until GH-582 lands.
2. **GH-617: a command that fails after its work is done.** Measured reason: on 2 lanes `verify gates`
   exited 2 after a green record. Rule: ahead of the existing M6 order; the lane count stays at six
   until GH-582 lands.
3. **GH-611: a lane keeps its lease live under load.** Measured reason: 36 refusals of one resume in 5
   hours. Rule: ahead of the existing M6 order; the lane count stays at six until GH-582 lands.
4. **GH-585: more than one resume after a peak window (same path as GH-611).** Measured reason: same
   path as GH-611. Rule: runs after GH-611, because tickets that share a declared path run one after the
   other.
5. **GH-614: the hour bound of the gate battery follows the measured battery time.** Measured reason:
   5 batteries lost to the bound on 2026-12-17. Rule: ahead of the existing M6 order; the lane count
   stays at six until GH-582 lands.
6. **GH-615: the other wall-clock budgets.** Measured reason: 13 of 22 recorded runs missed in the
   window. Rule: ahead of the existing M6 order; the lane count stays at six until GH-582 lands.
7. **GH-582: at most two batteries per host, then GH-596 re-admit after an environmental stop.**
   Measured reason: 3 stops, 26.5 lane-hours, waited for a quiet host or a battery slot. Rule: GH-596
   runs after GH-582, because tickets that share a declared path run one after the other; the lane count
   stays at six until GH-582 lands.
8. **GH-597: one battery per lane, started by the runner.** Measured reason: 93 `verify gates` calls
   for 22 recorded runs. Rule: ahead of the existing M6 order; the lane count stays at six until GH-582
   lands.
9. **GH-594: the read path of the hot verbs.** Measured reason: the short verbs take 8 to 20 seconds
   each. Rule: ahead of the existing M6 order; the lane count stays at six until GH-582 lands.
10. Then the existing M6 order of the plan, unchanged.

The 2026-12-20 owner priority note adds three open high-priority M6 tickets after these ten items and
before the existing M6 order: GH-628, GH-629 and GH-630. Preferred order: GH-627 is already delivered;
GH-628 runs after the delivered GH-627; GH-629 runs alongside GH-630; GH-630 runs after GH-611. The
tracker stays canonical for priority.

### 6.1 The rule

A lane stays on its stream, or its line, until that has no ready ticket. A lane that frees joins the first row of
the table below that is under its allowance at the open rung and has a ready ticket; a row with no ready ticket
is skipped. When every row is at its allowance or has no ready ticket, a free lane takes the first ready ticket
of the plan in the table's order, whatever the allowance; no lane idles while a ticket is ready. When a stream
needs a lane that the lines hold, the last line in the order yields first.

A ticket is ready when the tickets in its After column have merged and the surface check of section 7 finds it
ready. Inside a stream the order is the order of its table; a lane skips a ticket that is not
ready and returns to it when it is.

| Row | At 2 lanes | At 4 lanes | At 8 lanes | At 15 lanes |
|---|---|---|---|---|
| 1. Cheaper lanes | 1 | 2, until done | 0 | 0 |
| 2. The state store | 1 | 1 | 3 | 3 |
| 3. Landing and admission | 0 | 1 | 1, until done | 0 |
| The lines (A, E, D, R) | 0 | 0 | 2, in the order A, E, D, R | 4, one per line |
| The pool | 0 | 0 | 2 | the rest |

Each column sums to its rung. At 4 lanes the lines and the pool take a lane only by the third sentence of the
rule (every row at its allowance or without a ready ticket), when the streams leave one.

When the provider budget or a ceiling of the owner allows fewer lanes than the rung, the table is read with that
number in place of the rung, and the open rung stays as it is. A number between two columns of the table reads
the lower column. With one lane allowed: GH-594 first, then stream 1 in the order of its table until its sixth
ticket has landed, then stream 2 from its second ticket, then stream 3 in its order.

### 6.2 Stream 1: make every later lane cheaper

Twelve tickets; none is blocked. GH-571 and GH-543 landed on the day of writing (pull requests #605 and #607);
the other ten were open. The first six open rung 4. "After" names a hard prerequisite; a note names a preferred
order. A lane that holds a slot on one of them holds it in this stream's row. From rung 4 the stream holds two
lanes when their tickets declare no common path; a third comes only by the third sentence of the rule of
section 6.1, on a path disjoint from both.

| Order | Ticket | Milestone | After | What it shortens |
|---|---|---|---|---|
| 1 | GH-597 One gate battery per lane at a time, started by the runner | M6 | nothing | The PM's 46 of 84 `verify gates` calls (16.7 h); a battery no longer repeats inside a lane |
| 2 | GH-582 At most two gate batteries run on one host | M6 | nothing; taken after GH-597 where their declared paths overlap | The CPU bands measured with 2 and 3 long test runs, and most of the 12 aggregate timeouts |
| 3 | GH-591 The p95 budget of one timing test holds under concurrent gate batteries | M6 | nothing | One of the three tests that failed on timing only |
| 4 | GH-596 A lane stopped on an environmental gate outcome is re-admitted when the host is quiet, up to a bound | M6 | nothing | Most of the 26.2 lane-hours a day that lanes wait stopped (9 stops, 6 of them at gates) |
| 5 | GH-571 Fresh lane provisioning keeps its build bound under concurrent lanes (landed 2026-12-18) | M6 | nothing; the ticket asks to land before any raise of the lane cap | Lanes that start together stop failing the fixed 30-second bound |
| 6 | GH-585 Nine parked lanes resume within five minutes of a peak window's end, and a refusal names its lane | M6 | nothing | The 6 lease conflicts and 5 torn-store hits after the park of 2026-12-17 |
| 7 | GH-543 `step done` reports its duration split and meets a budget (landed 2026-12-18) | M6 | nothing (its write path is independent of GH-594) | 9.3 h a day over 82 calls, median 4.5 minutes |
| 8 | GH-595 `preflight` reports the duration of every check and meets its 60-second p95 budget | M6 | nothing | 7.6 h a day over 66 calls, median 2.9 minutes |
| 9 | GH-569 `workflow next` no longer refuses the reopen a late flag confirmation asks for | M6 | nothing | A change whose flag is confirmed after its preflight is stuck before the pre-code read |
| 10 | GH-417 A stop or restart of the daemon leaves in-flight lanes running; an upgrade starts the daemon again | M4 | nothing | A stop of the daemon no longer ends lanes; the state store's merge stage and line E need it |
| 11 | GH-542 The state service starts and stops with the daemon, survives an upgrade, and is reported | M6 | nothing; taken after GH-594, the same read path | With the service up a status read took 5.45 s and 159 MiB against 8.58 s and 614 MiB |
| 12 | GH-599 A review round resolves its seat at round start and records it | M6 | nothing | The 7 review rounds on 4 lanes that ran on a substitute without a record |

GH-417 is also a ticket of the state store's table (the merge stage needs it) and the first ticket of line E. It
is delivered once, here. Three open tickets of this stream name a path of the lifecycle core in their bodies
(GH-597 the prompts and the guide, GH-596 the guide, GH-599 the prompts and the `brief` family), and GH-542
does so by its title (the state service); section 7 orders them against line A by path. GH-569 names none.

### 6.3 Stream 2: the state store (milestone M7) and its interim relief

The longest chain of the backlog, so it has its own lane from the first day. Its tickets are filed in batches:
the five below exist; the decision record is filed when they have landed, on three defaults put to the owner on
2026-12-18 and in force unless he answers otherwise: the milestone's list of 71 tickets; the switch after the
core and the record work (34 tickets and 69 effort units before it); a closing record committed once a day
through one pull request. Each later batch is filed when the batch's prerequisites have landed.

| Order | Ticket | Milestone | After | What it gives |
|---|---|---|---|---|
| 1 | GH-594 `workflow status` and `brief change` read the store once per call | M6 | nothing (GH-572 is closed as superseded) | 87 to 90% of each of the day's 272 status and brief reads (1.17 h), and about 0.65 GiB less a call |
| 2 | GH-604 The store conformance suite on every implementation | M7 | nothing | The protection of the engine core, which needs it; a suite, not a measurement |
| 3 | GH-601 Discovery: SQLite under a realistic record load | M7 | nothing | The fixture and the arrival pattern every later rehearsal uses |
| 4 | GH-602 Discovery: the synchronous client bridge, and the service manager's notification | M7 | nothing | The bridge the thin client uses, and the watchdog's ping |
| 5 | GH-603 Discovery: the start-up cost of the CLI entry graph | M7 | nothing | What composition per command can reach |

Then the milestone's own order. The decision record. The engine core behind the existing store port, one lane
at a time until its port semantics have landed; on that lane the atomic batches, the leases and the schema
migrations come first, because the daemon and the import both need them. From there several chains run beside
each other: the worker daemon with its protocol and transports; the record in git; the import, the freeze and
the rollback of the earlier ledgers; and, from the daemon core on, the merge stage, where lane supervision moves
inside the worker daemon. Then the thin client and composition per command; install and upgrade; **the switch**.
After the switch: the verbs agents use most, the remaining readers, the specifications and the decision
amendments.

- **The switch** is an operation of the delivery loop, by the milestone's runbook, not a lane. It happens when
  the cutover's prerequisites have landed (the milestone lists them). Until then the product's own delivery
  runs on today's files, and GH-594 is its relief. The handover of the per-project dispatch daemons is the last
  part of the merge stage and follows the switch.
- **Tickets of other milestones it absorbs:** GH-583 by its scale rehearsal, GH-361 by its protocol.

### 6.4 Stream 3: make landing and admission scale

Nine tickets. It has a lane from rung 4. The first five are needed to open rung 8.

| Order | Ticket | Milestone | After | What it shortens |
|---|---|---|---|---|
| 1 | GH-573 Discovery: how ready pull requests are verified once and landed in one CI period | M6 | nothing | Its record chooses the landing rule: with one CI run per landing about 22 landings fit in 17 hours |
| 2 | GH-541 Landing tail: the engine re-syncs open lanes after each merge; the lane environment passes; the peak policy applies to landing sessions | M6 | nothing | The 12 hand-run re-sync and landing sessions behind nine merges on 2026-12-14 and 15 |
| 3 | GH-568 A red pull request is never left waiting: a held landing has a time budget; a CI failure the change does not cause can be waived with a record | M6 | nothing | Two ready pull requests (#559, #560) stood red for 4.7 hours on a systemic failure, with no class and no waiver path |
| 4 | GH-420 Provider choice follows quota: admission reads a fresh observation and parks an entry with headroom | M4 | nothing | The 8 launches refused at zero tokens on 5 lanes |
| 5 | GH-421 A lane survives a provider that runs out while it runs | M4 | nothing; taken after GH-420, the same engine code | A 22-hour plan outage stopped lanes; a lane parks with the cause and resumes at the reset |
| 6 | GH-593 Opt-in resource accounting for worker and gate spans | M6 | nothing | The ladder's checks, read from the tool instead of a hand-run sampler |
| 7 | GH-565 Landing owned by the engine: land on a green verdict, wake the CEO for an open gate | M6 | GH-541, GH-568, the record of GH-573; never beside GH-562, one wake mechanism | 9 of the last 13 landings needed no sign-off and no waiver, and each waited for a live session |
| 8 | GH-592 Provider resolution and quota-window history, joined to failed attempts | M4 | nothing; read after GH-420 | Makes orders 4 and 5 readable |
| 9 | GH-414 The pm and editor seats in the committed seat policy | M4 | nothing | The two seats resolve from the committed policy alone; the operator's override of them ends |

### 6.5 The lines: one lane at a time on each

A line has its lanes from rung 8; at rung 4 it takes a lane only when the streams leave one. When one lane
serves several lines it takes them in this order: A, E, D, R.

**Line A, the lifecycle core and the trackers its queue ticket needs.** Its tickets declare paths of the
lifecycle core; section 7 orders them against stream 1 and stream 2 by path.

| Order | Ticket | Milestone | After |
|---|---|---|---|
| A1 | GH-439 Paths: the conflict verdict and the locks | M6 | nothing (GH-435 has landed) |
| A2 | GH-336 The Jira backlog adapter | M3 | nothing (the two tickets its body names have landed) |
| A3 | GH-340 Multi-tracker per product | M3 | A2 (GH-338 has landed) |
| A4 | GH-367 Product-scoped queues and parallel products | M4 | A3 |
| A5 | GH-407 Planning runs ahead under a per-repository horizon, and a plan is checked for freshness | M4 | A4 |
| A6 | GH-351 The agent prompts on the tool's commands | M4 | A5 (the steps its body names are all delivered) |
| A7 | GH-352 Delivery through the tool alone, proven on real tickets | M4 | A6 |
| A8 | The M4 exit review, then the handover | none | A7, and every M4 ticket the exit criteria name |

**Line E, the daemon.**

| Order | Ticket | Milestone | After |
|---|---|---|---|
| E1 | GH-417 (stream 1, order 10) | M4 | nothing |
| E2 | GH-395 The production daemon runs resident | M4 | E1, A4 |
| E3 | GH-393 One resident daemon per worker, across all products on the host | M4 | E2, A4 |

**Line D, credentials.**

| Order | Ticket | Milestone | After |
|---|---|---|---|
| D1 | GH-396 Credential layers | M4 | nothing (GH-394 has landed) |
| D2 | GH-397 The credential store and the `auth` family | M4 | D1 |
| D3 | GH-399 Named credential profiles and product binding | M4 | D2 |
| D4 | GH-398 The doctor derives each product's required credentials | M4 | D2 |
| D5 | GH-400 Product membership by tracker group | M3 | D3, A3 |
| D6 | GH-401 Products import: a product set up on a worker from its repository | M4 | D4, D5, E3 |

**Line R, roles and sessions in the engine.**

| Order | Ticket | Milestone | After |
|---|---|---|---|
| R1 | GH-556 The context trace: what each role read, searched and edited in a change | M6 | nothing |
| R2 | GH-558 Session reuse inside a change: a resume verb for a role's session | M6 | R1 |
| R3 | GH-562 State-driven roles: the engine starts the role that owns the next step | M6 | R2, GH-541 |
| R4 | GH-563 Typed asks with a role as addressee | M6 | R3 |
| R5 | GH-564 A seat names a harness | M4 | R3 |

### 6.6 The pool: everything else, by one rule

A pool ticket is taken when its After column is met and the surface check of section 7 finds it ready, in this
order: priority high, then medium, then low, then none; inside one priority the ticket that unblocks the most
open tickets; then the oldest. A ticket that receives a milestone after this edition joins the pool by
amendment.

| Ticket | Milestone | Priority | After |
|---|---|---|---|
| GH-484 Retire the delivery aliases, the prior configuration, environment and state paths, and the install posture, with explicit migration | M4 | high | the switch (a proposal: so that it is done once) |
| GH-578, GH-579 The daemon's start on a real store, and a control client that disconnects while the daemon is busy | M4 | high | E2, if they still reproduce; otherwise re-verified on the state store's merged daemon and closed (a proposal) |
| GH-483 The active product surfaces name one name, with one historical mention in the top-level README | M5 | medium | nothing |
| GH-546 Archive each landed change as an annotated git tag | M6 | medium | nothing |
| GH-555 Reuse the shared background service for lane sessions: verify what runs today and close, or deliver | M6 | medium | nothing |
| GH-566 The lifecycle compaction policy for the delivery seats | M6 | medium | nothing |
| GH-567 A role cannot read its own output back | M6 | medium | nothing |
| GH-581 The repository's static checks run at the end of every delivery phase, before the review | M6 | medium | nothing |
| GH-583 The state store, its service and the daemon rehearsed at real size | M6 | medium | absorbed by the state store's scale rehearsal: closes when that ticket is filed |
| GH-584 A contract's list of paths follows the diff, and a path-only miss does not stop a step | M6 | medium | nothing |
| GH-587 Base-leg gate results carry no absolute host paths, so capsules pass the privacy scan | M6 | medium | nothing |
| GH-557 Pause a delivery by command on a declared cause, and resume when it ends | M6 | low | nothing (GH-545 has landed) |
| GH-442 Paths: the audit of conflict predictions | M6 | low | A1, and three landed changes that carry a verdict (delivered: GH-442 landed the read-only `retro conflicts` audit) |
| GH-443 The evidence vault: archive, export and video | M6 | low | nothing (GH-438 has landed) |
| GH-485 Repository links after the transfer, never initiating it | M5 | low | the owner starts the transfer |
| GH-586 A lane parked near its end leaves no uncommitted files, and closeout cleans its worktree | M6 | low | nothing (preferred after GH-557) |
| GH-358 Runner identity and execution topology | M5 | none | A4 |
| GH-359 The artifact reference model: binaries out of Git | M5 | none | GH-368 |
| GH-360 The human question inbox | M5 | none | A4 |
| GH-361 The service socket contract for external observers | M5 | none | met by the state store's protocol: closes when its protocol tickets are filed |
| GH-368 Delivery history and statistics export | M4 | none | A4 |
| GH-378 Spend reconciliation | M4 | none | nothing (its predecessors have landed) |
| GH-391 A declared lifecycle profile for config-only changes | M4 | none | nothing (GH-366 has landed) |
| GH-402 A tracked repository-local overlay is refused | M4 | none | nothing |
| GH-468 Lane containment follow-up: shell and glob, and the tool-call bound's live source | M4 | none | nothing |
| GH-469 The acceptance-admission seam | M6 | none | nothing |
| GH-553 The contract refuses a confirmation of owner-only flags by the PM role | M6 | none | nothing |

## 7. The surface check

Two comparisons decide whether a ticket may start.

**The engine's, at the dispatch and at every resume.** It is not changed by this plan. It reads each live
lane's declared paths from that lane's worktree and the requesting ticket's from the invoking checkout. A
dispatch or a resume whose scope shares a hard-locked path with a same-repository live lane refuses
`queue.lease-conflict`; a soft overlap is admitted and reported non-gating, a live lane recorded in another
repository contributes no lock (an absent repository identity compares conservatively as the same repository),
and a disjoint scope is admitted at any count. A ref whose contract is not in the invoking checkout declares
no path for the engine: that is every ticket at its first dispatch (the lane writes its contract in its
worktree) and every resume run from the main checkout (the contract stays in the lane's worktree until it
lands), so the overlap rule refuses neither, and the check below is the only check of paths before either;
the rule bites only an invocation whose checkout holds the contract. Two refusals start no lane and name no
path: a genuinely unreadable existing live lane (a durable record whose recorded worktree is absent where
the live lease does not postdate the newest durable record, or a contract that does not parse) refuses a
claim fail closed with `scope:unreadable; ref:<ref>`, and a live repository-exclusive lease (the daemon's,
or an operator's `queue claim`) refuses every lane. Under the GH-686 provisioning arm, a provisioning live
lane is not a genuinely unreadable existing lane: a provisioning live lane is a live lease whose ref has no
durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live
lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree
path is absent on disk while re-provisioning runs, resolves provisioning pending, is re-resolved outside
the fence through the injected `claim-fence` delay (existing 1 000 ms step) within `queue.lease-ttl`
(default 90 000 ms), is admitted by resolved overlap once readable, and refuses `queue.lease-conflict`
detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended at the
bound; live-scope resolution applies one precedence — a durable `dispatch.lane` record decides from its
newest record (a `worktreePath` reads that worktree and a pathless record reads the invoking checkout
regardless of any `dispatch.lane-worktree` record), and only when no `dispatch.lane` record exists does
the newest pre-session `dispatch.lane-worktree` record's `worktreePath` supply the worktree. The absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record. A lane that
edits a file without declaring it meets the collision at its sync or its review.

**Which verdict stands: the delivered lock-class table.** The table declared under `lockClasses` in
`.jaiship/config.yaml` (`delivery.lock-classes.v1`, closed keys `schemaVersion`, `hard` and `soft`) is read at the
merge base, never the working tree: a hard pattern match wins over a soft match, an unmatched path resolves hard,
a declared glob or folder is conservatively hard unless only soft can match, a working-tree table edit changes no
class, and an absent or unreadable table at the merge base falls back to all hard with a non-gating warning. The
shipped table encodes the frozen sets at the 2026-12-18T17:32Z snapshot (the 30 merged pull requests before that
snapshot):

- **30 hard lifecycle-core patterns:** `packages/cli/src/commands/contract.ts`, `packages/cli/src/commands/state.ts`,
  `packages/cli/src/commands/state-service.ts`, `packages/cli/src/commands/workflow.ts`,
  `packages/cli/src/commands/step.ts`, `packages/cli/src/commands/brief.ts`,
  `packages/cli/src/commands/blockers.ts`, `packages/cli/src/commands/decisions.ts`,
  `packages/core/src/domain/contract-*.ts`, `packages/core/src/domain/state-apply.ts`,
  `packages/core/src/domain/blockers.ts`, `packages/core/src/domain/brief.ts`,
  `packages/core/src/domain/change-brief.ts`, `packages/core/src/domain/workflow-state.ts`,
  `packages/core/src/domain/step-state.ts`, `packages/core/src/domain/change-write-transaction.ts`,
  `packages/core/src/domain/change-lock.ts`, `packages/core/src/domain/change-generation.ts`,
  `packages/core/src/domain/change-open-items.ts`, `packages/core/src/domain/contract-write.ts`,
  `packages/core/src/state/index.ts`, `packages/core/src/state/ledger.ts`,
  `packages/core/src/state/shard/**`, `packages/core/src/state/driver/**`,
  `packages/core/src/state/service/**`, `.opencode/agents/pm.md`, `.opencode/agents/coder.md`,
  `.opencode/agents/reviewer.md`, `.opencode/agents/contract-author.md`, `doc/guides/change-lifecycle.md`.
- **15 soft shared-file paths:** `packages/cli/src/production.ts`, `tests/checks/doc-conformance.test.ts`,
  `tests/structure/content-inventory.test.ts`, `tests/fixtures/ports/v1-contract-inventory.json`,
  `packages/core/src/contracts/index.ts`, `packages/core/src/index.ts`,
  `doc/spec/features/feature-state-layer.md`, `doc/spec/features/feature-workflow-family.md`,
  `tests/fixtures/dispatch/operator/contract-baseline.ts`, `packages/core/src/domain/index.ts`,
  `packages/cli/src/help.ts`, `doc/spec/features/feature-config-layer.md`,
  `packages/core/src/config/catalog.ts`, `doc/spec/features/feature-dispatch-engine.md`,
  `tests/structure/inventory.json`.

A path of the core that this list misses is inside it all the same, and the table is amended the day he sees it. A
contract path may only escalate a soft path to hard with `lock: hard` and a required non-empty `lockReason`; a
declaration naming `soft` or omitting or blanking `lockReason` is refused, so a hard path is never demoted. The Work
section compiles to one deduplicated path list carrying write-if-any access, edit, effective lock class and a
caller-supplied repository identity that is never stored in the contract.

`jaiship contract conflicts <ref> <ref>` is delivered and read-only: it accepts exactly two refs, reads both stored
current-repository contracts under the single current invocation repository identity, writes no file, event or
commit, and returns the closed verdict (`parallel|serialize|order`), conflict class, lock class, overlapping paths,
reason and deterministic order (earliest stored contract write first, lexicographic ref tie-break; argument order
never changes the result). Shared writes under `tests/` classify as `test-overlap`, lockfiles and generated
inventories as `generated-or-lockfile`, and the rest as `write-overlap`; a hard overlap returns `serialize`, a soft
write overlap returns `parallel` with advisory order, a one-writer/one-reader soft path returns
`parallel`/`read-only-overlap`, and two reads or no overlap returns `disjoint`. Identical relative paths in unrelated
repositories are not a conflict.

A hard lock is exclusive at queue and dispatch admission and in the commit fence: an overlapping same-repository hard
lock refuses `queue.lease-conflict` at admission with zero lease appended and refuses a candidate commit with
`commit.path.hard-locked` and zero staged or committed work, while a soft overlap is admitted and reported non-gating
in `softOverlaps`. `brief change <ref>` and `push <ref>` (recomputed before pull-request creation with no state
writes) report the same-repository conflict verdicts; a commit records an out-of-scope write as a
`change.paths.out-of-scope` scope finding and an undeclared path inside a declared folder or glob as a never-gating
`change.paths.undeclared` warning. The audit of conflict predictions (T7) is delivered as the read-only
`retro conflicts <ref> --base <base>` verb in the `retro` family (GH-442): one invocation audits one landed change,
recomputes each recorded prediction only through the delivered engine against the actual landed diffs since the
audited change's own base commit date when its recorded base facts resolve, else since the `--base` commit date as
the documented fallback; an empty changed-path read is the `empty-diff` absence and the audited change's own
`doc/changes/**` change folder never counts as undeclared drift; it reports the design-pack misprediction rate and
the learning signal, and never gates a merge — it exits 0 on every data outcome, writes nothing, and reports
missing data as a classified absence row, never as zero. The comparison by hand is retired: the lock-class table
replaces it.

## 8. What the earlier epic changes in the tickets still open

A ticket's body keeps the words of its day. This table is the correction the brief of each ticket carries.

| Ticket | The correction |
|---|---|
| GH-407 | Planning ahead produces the contract, written in one pass by one author; the freshness check is the preflight that runs again at admission |
| GH-391 | A declared lifecycle profile is a workflow template; no profile outside the template |
| GH-367 | The queue consumes the conflict verdict of GH-439; the brief is `brief change`. Its body names M3-S6, which is GH-340: line A delivers GH-340 first |
| GH-351, GH-352 | The prompts call the final families: `contract`, `state`, `spend`, `workflow`, `step`, `brief`, `blockers`, `decisions`, `review`, `obligation`, `lint`, `preflight`, `evidence`, `context`, `retro` |
| GH-368 | The export adds the cost record of `measurement-baseline.yaml` and the events of the capsule |
| GH-360, GH-361 | Questions are typed open items; the cost record is the source of spend; GH-361 is met by the state store's protocol |
| GH-378 | A name beside `spend change`, in the `spend` family |
| GH-336, GH-340 | The lifecycle mapping follows the `workflow` family and the sync table of `12-deterministic-core.md` |
| GH-414 | The seat table gains no role here: the roles the epic installs are in it since T2 and T4 landed. The operator overlay keeps its other rows; its pm and editor rows become redundant |
| GH-420, GH-421 | Admission runs the preflight again before a lane is admitted |
| GH-594 | Its "once GH-572 lands" is void: GH-572 is closed as superseded, not delivered |
| GH-398, GH-399 | Both need GH-396 and GH-397 only; the one-line order of line D is a preference |
| GH-582 | Its brief adds one record: the wait of each call for a slot, in seconds, on its gate outcome |
| GH-439 | It is A1 of line A and has landed (its body says A10, after T5). Its lock-class table encodes section 7: the thirty lifecycle-core patterns are `hard` and the fifteen shared-file paths are `soft`, and `contract conflicts <ref> <ref>` is delivered |

## 9. What is not a lane

- **GH-440**, the epic of structured change artifacts: a tracking issue; it closes when its last tickets (GH-439,
  GH-442, GH-443) have landed.
- **GH-342**, the M3 delivery questions: the owner answers in comments when he wants; it blocks nothing.
- **The M4 exit review and the handover** (A8): a review and one reversible act.
- **The rung checks and the amendments** of section 4: the CEO's, with their readings.
- **The operator's acts at a landing**, done by the delivery conversation when the ticket that needs them lands
  and recorded on that ticket: the flag of GH-565 (`landing.engine-owned`, off by default) is the owner's to
  turn on, when the landing classes the engine recorded with it off have been read; the protection rule of
  the integration branch follows the record of GH-573 (the owner's, a setting of the repository); the rows of
  the pm and editor seats leave the operator overlay when GH-414 lands.
- **The switch of M7, the handover of the per-project dispatch daemons, and the daily closing records:** operations
  of the delivery loop.
- **Two deferrals are proposals** until the owner answers: GH-484 after the switch, so that one migration retires
  the earlier paths; GH-578 and GH-579 on the state store's merged daemon. The default of each is the proposal.
- **The pilot gate of decision 69** (the structured change concept): its verdict was never recorded in the first
  edition's status table, and T5 (GH-438) landed on 2026-12-17. Default in force: the gate stops no ticket of
  this plan. Whether a verdict is written back into the concept is the owner's question, put to him on
  2026-12-18; the default is none.
- **The 65 open issues without a milestone.** They are outside this plan. A triage proposal of 2026-12-18 sorts
  them into 38 to close (12 delivered, 9 superseded, 9 stale, 8 epic containers whose children are triaged) and
  27 to keep (2 with a proposed milestone, 24 for the owner to decide, 1 blocked outside the repository). Nothing
  is closed until the owner approves the list.

## 10. Status and checkpoints

The tracker is the live status: a merged ticket is closed, and a ticket of a table below that lands before this
edition is adopted is done. When this edition was written (2026-12-18, 18:48Z), three tickets were in
flight: GH-542 running, and GH-541 and GH-568 waiting for their landing with an open pull request
(#590, #598); GH-571 and GH-543 had landed that day (pull requests #605 and #607). Lanes in flight are not stopped;
a new lane starts only into a free slot, so the first new lane is the first ready ticket of the rule of
section 6.1. The structured change concept's delivery handoff keeps the first edition's sequence as its
own record; this plan supersedes its order, and its three sentences about the plan are corrected with this
edition.

The retrospective of a day runs once a day after the second peak window, over the 24 hours before its start.
Its report holds the readings of section 4 and is kept with the operator's records of the host; an amendment
that opens or closes a rung names the report and its window.

The measure of section 2 is read every day by the retrospective. The CEO reconciles this plan at four
checkpoints, in one documentation pull request each, with the evidence read for each line.

| Checkpoint | When | What is recorded |
|---|---|---|
| Each rung | The day a rung opens or closes | The 24 hours of checks with their readings, and the tickets that landed for it |
| End of stream 1 | Its 12 tickets merged or parked | The reading of section 2 again |
| The switch | The state store's cutover done | The reading of section 2 on the new store; the open rung |
| End of M7 | Its last stage landed | The exit criteria of its milestone |

## 11. Amendments

Append only. An amendment names what it changes, why, and who authorized it.

- 2026-11-29: the plan is written by the CEO on the owner's answers of that day. CEO-agent authorized under
  user-delegated autonomous authority.
- 2026-12-07: **prep waves and scoped delivery.** Prep-only lanes run in parallel (up to four), taking tickets
  from clarify through DoR, stopping at READY, committing their artifacts, and not delivering, syncing or
  opening a PR; delivery batches changes with disjoint declared scopes (section 5), while line-A delivery stays
  serial. This amends the two-lane sentence of section 1. The lane cap is the operator overlay's
  `lane.max-concurrent-lanes` (4 at adoption). The owner owns the provider budget and tops it up; the 5 USD floor
  is not a lane limiter and only a provider failure stops a lane. Weekday peak windows still apply. Why: the
  owner instructed the CEO on 2026-12-07 to maximize parallel delivery where technically feasible; the
  structured contract makes declared-scope batching possible. Authorized by the owner; CEO-agent authorized
  under user-delegated autonomous authority (CEO-D-201). [Second edition's note: the entry is carried word for
  word; its section numbers are the first edition's. Its section 5 is the surface check, section 7 here. The
  lane cap it names is replaced by the ladder of section 4, and no lane is dispatched as preparation alone
  under this edition (section 3).]
- 2026-12-07: **prompt adoption is part of command delivery.** Adopting a delivered command into the prompts
  agents are expected to use is part of delivering it, not deferred cleanup. For each affected command: identify
  agent and command-wrapper consumers; `@toolsmith` updates the prompts against the actual candidate grammar,
  production wiring, output fields and error behavior; add the prompt work, affected files and validation to the
  change contract; remove contradictory instructions and retired command calls across all consumers; regenerate
  the Claude plugin from the canonical `.opencode` sources; verify prompt conformance, help coverage and the
  composed agent-to-command path; ship the compatible binary and definitions together through the established
  merge and install process; and confirm installed-revision parity before admitting subsequent work, never
  assuming a running session reloaded its prompt. Apply incrementally to GH-436 (bundles, workflow and step
  state, handovers, supported batch operations), GH-437 (classification and earned review rounds), GH-438
  (obligation verification and evidence commands), GH-407 (preparation scheduling and freshness behavior) and
  GH-351 (remaining broad native-engine orchestration). Guardrails: do not require commands merely because they
  appear in the concept or help: verify production wiring; preserve independent review, required gates,
  evidence and authority boundaries; keep prompts concise and current-state-only; no prompt-only workaround for
  a runtime defect; no efficiency claim from missing telemetry; do not hot-edit globally installed definitions
  while lanes are running. Why: the owner's 2026-12-07 instruction after the toolsmith handoff reviewed the
  prompt-adoption gap. Authorized by the owner; CEO-agent authorized under user-delegated autonomous authority
  (CEO-D-203). [Second edition's note: the entry is carried word for word; its one em dash is a colon here.]
- 2026-12-18: **second edition.** The order is rebuilt around what shortens every later lane, with the state
  store's chain on its own lanes from the first day; the lane count becomes a measured ladder (section 4): 2 at
  adoption, rising by rung to the owner's ceiling of 15 of 2026-12-16; the 25 closed tickets, the red-base rule,
  gate 0, the pilot section and the first edition's line B are removed; line A keeps its name and its order
  from the paths and locks on, and takes the two tracker tickets its queue ticket needs; the open tickets of
  M3 to M6 are re-ordered and M7 is added. Superseded by the ladder: the decision of 2026-11-29 that the
  structured change artifacts epic comes first, and that line A has priority when the provider budget allows
  only one lane. The pilot's gate (decision 69) has no recorded verdict in the first edition's status table,
  and T5 (GH-438) has landed: the pilot section is removed, the missing verdict is recorded here as missing,
  and the question of a verdict is put to the owner with the default of section 9. The CEO's proposals are
  those of the status line above, each in force until the owner changes it by amendment.
  The three sentences of the structured change concept and the row of the planning index that describe the
  first edition's lines are corrected in the same change. Why: the owner's direction of 2026-12-18 to put
  delivery speed first and to run up to 15 lanes as the measured limits allow.
  Authorized by the owner for the rewrite and the aim; CEO-agent authorized under user-delegated autonomous
  authority for the order, the ladder, the deferrals and the triage.
- 2026-12-20: **third edition.** The 2026-12-19 retrospective reads 29 hours with 14 lanes and re-ranks
  the order on three measures: stop hours without an owner gate (35.0 against under 10), lock answers
  (980 against under 150) and missed recorded runs (13 of 22 against under 1 in 4). The ten
  bottleneck-fix items of 2026-12-19 stand ahead of the existing M6 order: GH-616, GH-617, GH-611,
  GH-585 (after GH-611), GH-614, GH-615, GH-582 with GH-596 after it, GH-597 and GH-594; the lane
  count stays at six until GH-582 lands, and tickets that share a declared path run one after the
  other. The 2026-12-20 owner priority note names GH-627 (already delivered), GH-628, GH-629 and
  GH-630; the three open high-priority M6 tickets GH-628, GH-629 and GH-630 are listed after the ten
  items and before the existing M6 order, with GH-628 after the delivered GH-627, GH-629 alongside
  GH-630 and GH-630 after GH-611, and the tracker stays canonical for priority. The second edition was
  missing five of the ten tickets and the 2026-12-19 retrospective metrics. Existing streams, rungs,
  lines and all other sections stay byte-identical. Why: the owner instruction of 2026-12-19 and the
  owner priority note of 2026-12-20. Authorized by the owner; CEO-agent authorized under
  user-delegated autonomous authority.
- 2026-12-29: **One service and one database per host, for every product and repository.** The
  acceptance the owners of the store's issues are held to is filed as one addendum on each: GH-340
  routing, GH-399 credentials, GH-367 scheduling, GH-407 freshness, GH-439 conflicts, GH-417
  survival, GH-395 launch, GH-393 ownership, GH-401 import and GH-368 reporting. GH-583 takes a
  pointer only and closes when the ticket that absorbs it is filed and names it.
  Three edges inside the order of section 6.3. Queue and launch work (GH-367, GH-395) runs against
  injected ports before any service exists; GH-395 closes on a lane launched without its forge
  credential on typed reads and keeps its delivery credential for sends, and the switch off that
  credential, with its tests, is GH-393's exit once typed reads and sends work for a single product.
  GH-401 follows the registry and gates the activation of further products, and no scheduling work.
  At the storage switch ordinary file access to the store ends and a locked maintenance export
  stays; the one-shot path's code is retired after the switch.
  Four rules supersede earlier decisions of the store's design: readiness means writes accepted; a
  caller's authority is a grant the service issues; a restore sits behind a barrier; a rollback is
  maintenance. From this amendment on, no issue with an addendum is dispatched without it in the
  lane's brief, and a lane already delivering one takes it at its next resume. Authorized by the
  owner (his answer that the addenda are filed without a further check); worded by the CEO agent
  under the owner's delegated authority.

  **Rehearsal cases for the ticket that absorbs GH-583,** in three groups, each owned by the step it
  precedes; the fixture generator and harness of GH-601 are reused. The ticket closes on its first
  group; the other two are gates of the steps they precede. Every scenario that is not a declared
  limit passes or fails with a follow-up; 'unsupported' is one pre-declared configuration, never the
  name of a failed run.
  - *Before the storage switch (the storage and client owners), on injected launcher records and an
  injected provider.* The existing cases: a lost acknowledgement; an expired cursor; a provider
  outage; a saturated slot; a resumed second clone; the loss of a worker. A killed writer with a
  committed reply lost on its way back and a live lane: the lane's retry with its original request
  id is answered from the committed receipt, and its grant still stands. A kill at each publication
  boundary, after which one whole generation is live and its grants stand. A stale guard of the same
  identity offered under an unchanged marker, which takes recovery. A restart of a recovered
  service, after which its barrier's epoch stands.
  - *Before the scheduler handover (the effect and process owners), on a candidate with the real
  launcher and provider.* A stop and restart with lanes in flight; a kill that the watchdog detects;
  two compatible upgrades in a row with one lane in flight through both, and one incompatible
  upgrade, in which every lane drains or is parked with a checkpoint before the swap, the installer
  refusing an upgrade that would drop a protocol a live lane speaks and the incompatible one beside
  a live lane when the daemon was not stopped and drained. A lane presenting a launch the launcher
  does not vouch for, and a holder that presents nothing, neither of which frees or takes a slot. A
  lane that started after the snapshot, sent, and died before the corruption: its target is held
  until its send is resolved. A restore over a database in recovery and, mid-recovery, from an image
  that is itself in recovery, after which no hold, ask or elapsed bound is lost; a replaced database
  that cannot be read, after which sends stay held across every scope the worker could have touched
  until each unknown is resolved. After a restore, one logical reconciliation per effect in flight,
  each request charged to the meter: a comment found by its marker observed and one missing from a
  complete listing asked about, never posted twice; a branch absent at its ref sent once for an
  open, approved change, and a creation whose change is closed asked about; one ask for each change
  still unreconciled at the bound; a listing longer than the recovery's share, continued from its
  persisted position across a restart and parked as an ask at the declared limit. An approval
  withdrawn in the change's record, after which the change sends nothing; one lane's release beside
  a live sibling, whose grant survives; a branch deleted between the read and the send: an ask,
  never a recreated branch; a status set A, B, A: the last is applied; a late retry of the first
  occurrence: answered from its record, never sent; a rejected action authorized again: a new
  intent; an operation whose provider offers no usable condition: refused before the send. After a
  change is approved, in separate cases its checkout's head is moved and a push hook is planted:
  only the approved commit reaches the bound endpoint and no hook of the lane runs; in a third its
  remote is re-pointed: a typed refusal and zero sends. A lane's direct push is tried once with a
  credential helper configured in its checkout and once with a synthetic default SSH identity in the
  account's `.ssh`: the first is a refusal, the second is the declared limit unless refused. A lane
  shell reading the database file is the declared limit under a shared identity and a refusal under
  a service identity of its own. Mixed load, simultaneous full commits, a checkpoint, the guard and
  hosted lanes at once, with a budget table of the service's and each command's time, CPU and
  memory: the overhead baseline's workload, run again here.
  - *After the handover (the operations owner): sustained live evidence.* Continuous higher-ranked
  arrivals and all-refused spare capacity, with the cohort frozen at the wrap and no product passed
  over K turns in a row while it had eligible entries; the whole outage of a restart at real size; a
  share whose bound is not yet set reported, not passed. Distinguish clients from running lanes and
  completed from censored attempts. A throughput claim needs quality and coverage alongside it.
- 2026-12-29: **The service runs the loop: control without a resident session.** From a declared
  queue the service runs each ticket end to end: admit, dispatch, wait, land, re-sync the open
  lanes, close out, take the next. The service runs queue coordination without a resident AI
  session. Delivery roles run by state. Both merge policies use the same post-merge steps.
  Owner-reserved questions always go to the owner, and `ask.route` selects the recipient of other
  eligible questions. The policy is two keys. `landing.merge-policy` is `engine` or `ceo`, with
  unset default `ceo`; an explicit pin is never moved. The delivered `landing.engine-owned` is the
  `engine` value of `landing.merge-policy`, not a second switch: a legacy `true` maps to `engine`,
  an explicit `false` pins `ceo`, and conflicting declarations are refused. Outside opted-in loop
  control the shadow-only behavior and rollback switch stay unchanged. Promotion of the unset
  default to `engine` needs a complete, non-empty window of paired decisions on identical inputs
  under one policy revision (a proposal: 20 landings or 7 days, zero disagreements); missing,
  truncated, stale or unreadable evidence blocks it, rejected proposals count as disagreements,
  and the comparison and atomic policy change are recorded as events. Under `ceo` the service
  issues a coordinator decision, distinct from the owner's `q-landing` and `q-held`, with answers
  approve, defer and return for work; the CEO session holds a coordinator grant scoped to that
  ask, and the service consumes an authorized answer once, rechecks head, target, policy,
  approvals and a fresh verdict before the guarded merge, and rejects a stale answer. Owner gates
  and waivers stay the owner's. Every ask is bound to repository, change, cause and occurrence,
  upgrade failures included; the owner's durable channel is the typed question on `jaiship status`
  and the board's asks. On a confirmed merge one landing tail per repository and merge identity
  sets any upgrade hold atomically, schedules scoped sync work, closes out the landed change and
  notifies the scheduler; only the scheduler admits, subject to all holds. GH-706 owns the
  controller contract: the state table, persisted wakes and budgets, the tail order and the
  durable ask producer with the owner fallback until the CEO launch exists. GH-707 owns
  closeout after landing. GH-708 owns scoped re-sync after a landing. GH-709 owns the
  recoverable self-upgrade: admission hold, desired revision, a bounded job that survives a
  daemon stop, verification before release and a verified recovery state. GH-710 owns tracker
  priorities and links in the queue projection, with admission keeping the live union. GH-711
  owns the conflict ladder from the typed refusal reason through bounded sync, untrusted brief,
  bounded episodes and the ask. GH-712 owns the merge policy, the coordinator decision, single
  consumption and recheck, and the promotion rule. The addendum on GH-562 carries only the
  bounded CEO launch: seat, peak window, refusal and exit tests. From this amendment on, no
  ticket named here that has an addendum is dispatched without it in the lane's brief, and a lane
  already delivering one takes it at its next resume. Authorized by the owner (instruction of 29
  December 2026); worded by the CEO agent under the owner's delegated authority.

## 12. Kickoff and resume prompt

The prompt the owner gives the delivery conversation. It is complete on its own.

```text
You are the CEO agent in autonomous mode for the open-source product. Deliver the pending tickets
of M3 to M7 in the order of doc/planning/oss-tooling/delivery-master-plan.md, on main-tools. That
file is the order of record. Read it first: the ten lines, the owner's decisions of section 1, the
measure and the bounds (sections 2 and 5), how a lane runs (section 3), the ladder of section 4,
the rule and the tables of section 6, the surface check of section 7, then sections 8, 9 and 11.
Then read the operator's standing rules for the host; they apply and the plan does not restate them.

Start:
1. Read the state before the first lane (section 3) and record the evidence for each line. Lanes
   in flight are not stopped; a new lane starts only into a free slot.
2. The allowance table of section 6.1 is the limit, and you hold the rung with your dispatch and
   resume decisions. Set the lane cap to the open rung of section 4 once the running count is
   within it.
3. Fill each free slot in turn: the first goes to stream 1 and the second to stream 2, each at
   the first ready ticket of its table; a lane that holds a slot on a stream already holds it
   there. When a lane frees, its slot goes first to a lane that is parked or stopped (section
   3), then by the rule of section 6.1: the new lane joins the first row that is under its
   allowance and has a ready ticket.

On every ticket:
- The ticket's brief carries the correction of section 8 where its row has one, and says when a
  dependency named in its body is already closed.
- Never dispatch a ticket whose prerequisites are not merged, or that the surface check of
  section 7 finds not ready: a path of the lifecycle core that a lane in flight declares, or a
  path outside it that is not a shared file and that a lane in flight declares. Make the same
  check before every resume. Never start a lane inside the peak window.

The lane count:
- Raise it one rung when the open rung's checks have held for 24 hours (seven days for the last
  rung) and the rung's tickets have landed. Before the raise to 15, put it to the owner once with
  the readings of the seven days at 8 lanes; the default is the raise when they are green.
  Record every raise in section 11 with the readings.
- Lower it one rung the day a check fails, with the reading recorded. It does not go below 2.

Resume after any interruption:
- Read section 10 and section 11 of the plan, then the live state of every lane (the lane and the
  delivery status commands, the branches and the worktrees).
- Lanes that hold a slot keep running. Resume what is stopped or parked in the order of section 3.
  A freed slot goes first to a lane that is parked or stopped, then to a new lane by the rule of
  section 6.1.
- Continue at the first ready ticket of each stream, line and the pool.

Stop when every ticket of the plan is merged or parked with a recorded reason; then write the
durable stop signal.
```
