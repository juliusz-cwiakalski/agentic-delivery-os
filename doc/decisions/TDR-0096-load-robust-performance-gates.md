---
id: TDR-0096
decision_type: tdr
status: Proposed
created: 2026-12-19
decision_date: null
last_updated: 2026-12-19
summary: "GH-591: a CI performance gate over a pure product fold gives the same verdict on an idle host and under concurrent gate-battery load by asserting two facts and reporting one reference. It asserts a deterministic bounded-work count over the product's examinations of its input (a test-side Proxy over the event list counting numeric-index reads, bounded per fold at 8 × (records + events)), and it asserts the stated budget unchanged as process CPU-time p95 from `process.cpuUsage()` over a fixed nearest-rank sample series; wall-clock p95 is measured and printed as a non-gated reference and the test declares its own timeout. TC-SPEND-011 applies the rule at 10 000 records and 10 000 phase events: at most 160 000 numeric-index reads per fold and CPU-time p95 <= 2 000 ms over 20 samples (nearest rank at index 18), wall-clock p95 printed, a 60 000 ms timeout; the 1 000-record 500 ms reference point stays documented and is not gated by this suite. The rule's precondition is delivered on its merits: `joinSpendByRunId` filters the whole event list once per record (about 100 000 000 examinations at 10 000 × 10 000, which trips the count after 16 records), so GH-591 builds one event-by-runId index before the record loop and the join becomes linear with its attribution semantics unchanged. CPU time is load-robust, not load-independent: it still carries cache and memory contention and is process-wide in Bun, so the same-verdict property rests on the count and on the margin the linear join creates; the rule is for pure in-process folds and does not extend to work that waits, spawns or reads outside the process without a new decision. This is the repository's first CPU-time-gated budget. It binds TC-SPEND-011; TC-PROJ-037, TC-PARITY-003 and the GH-575 timing-budget family are not converted here, and a family change cites this record instead of copying the test. No record is amended or superseded. It is Proposed and the owner accepts it at the GH-591 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "the repository gate battery's performance gates: TC-SPEND-011 over the spend join, the performance-budget statements it evidences, and the spend join's cost"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "A wall-clock gate that fails on host contention alone turns the whole `pnpm check` aggregate red for the change that carries it. Between 2026-12-15 and 2026-12-18 four changes recorded TC-SPEND-011 red at 2 101 to 8 667 ms or timed out against an unchanged 2 000 ms budget, with the test and the join untouched since 2026-12-01, and each red cost a rerun of an aggregate battery that measured 1 707 s on 2026-11-30 and 3 293 to 3 901 s in the GH-571 gate runs. After this decision a red TC-SPEND-011 is a product regression, and the join step of a 10 000-record spend report drops from about 800 ms to tens of milliseconds."
customer_impact: "A developer or a lane running `pnpm check` reads one message naming the observed CPU-time p95, the wall-clock p95, the sample count and the budget. The verdict no longer depends on which other batteries share the host, and a super-linear regression reports in milliseconds on the count. The `spend` report over 10 000 records is byte-identical and its join step answers sooner."
classification:
  domains: [testing, performance, gate-integrity, ci, spend, build-tooling, developer-experience]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: medium
  urgency: medium
  uncertainty: medium
  blast_radius: team
  recurrence: recurring
governance:
  driver: "@decision-advisor (GH-591 readiness round 1, RFIND-07, routes the repository's first CPU-time-gated budget to a system record; the PM's brief fixes the decision, its alternatives and its boundaries; this record)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-591 pull-request review; AI does not accept this R2 record and grants no authority until then"
  contributors:
    - "@pm (the GH-591 ticket intake and the remediation receipt that routes RFIND-07 here)"
    - "@contract-author (contract revision 2: DEC-01 to DEC-05, OQ-01, AC-01 to AC-04, VFACT-01 to VFACT-10, PROOF-01 to PROOF-04)"
    - "@readiness-reviewer (Definition-of-Ready round 1: RFIND-01 to RFIND-09, and the reproduction that measured the loaded-host failure, the count's trip point, the linear prototype's CPU under load and the process-wide scope of `process.cpuUsage()`)"
    - "@decision-advisor (repository analysis over the gate suites, the spend join, the performance-budget pages, the gate-battery records and four changes' pm-notes; this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-591 pull-request review)"
  performers:
    - "GH-591 PH-01 (the event-by-runId index and its semantic-equivalence case), PH-02 (the TC-SPEND-011 rewrite and one recorded loaded-host run), PH-03 (the three performance-budget pages, executor @doc-syncer) and PH-04 (the doc-conformance pin and the changeset)"
    - "@pm (orchestration, lifecycle state, the contract revision that cites this record, and landing this record and its index row through the commit primitive)"
  informed:
    - "Developers and lanes running `pnpm check` in this repository: a red TC-SPEND-011 is a product regression, not host contention"
    - "Authors of the other timing budgets in the GH-575 family (TC-PROJ-037, TC-PARITY-003) and of the gate-battery concurrency limit (GH-582)"
    - "Future authors of a performance gate over a pure fold"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, critic, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A run of TC-SPEND-011 is observed to fail on CPU time while the join stays under its examination bound, or its verdict is observed to differ between an idle and a loaded host: D-2's metric is reopened with both runs' printed CPU and wall p95 and the host load."
  - "A regression that is super-linear in the records alone, or in an input other than the event list, is observed passing the examination bound: D-1's instrument is widened or complemented."
  - "The GH-575 family change proposes to convert TC-PROJ-037, TC-PARITY-003 or another budget to this method: that change cites this record and decides each budget's eligibility (a pure in-process fold, the CPU-time margin under load, the spawned work), never by copying TC-SPEND-011."
  - "A budget over work that waits, spawns a child process or reads outside the process is proposed as CPU-time gated: that is a new decision, because process CPU time does not carry that work."
  - "Bun's `process.cpuUsage()` semantics change, or the pinned Bun version moves: D-2's sample source is re-verified by execution before the gate is trusted on the new version."
  - "A wall-clock latency regression is observed in the printed reference while the gate is green, or the owner asks for an elapsed-time bound again: the reference policy is re-decided."
  - "The gate-battery concurrency limit (GH-582) lands, or the documented concurrent load changes: the loaded-host run is repeated and the reference load named in the test header is updated."
  - "A performance gate is observed folding its own instrumentation into the gated CPU figure without saying so in its header: D-1's measurement rule is reopened for that gate."
links:
  # TDR-0095 was the last record in doc/decisions/00-index.md when this record
  # was authored, so the next free TDR number is TDR-0096.
  related_changes: ["GH-591", "GH-576", "GH-571", "GH-545", "GH-470"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/spec/features/feature-spend.md"
    - "doc/spec/features/feature-cost-join.md"
    - "doc/spec/nonfunctional.md"
    - "doc/changes/2026-12/2026-12-19--GH-591--spend-join-p95-load-robust/chg-GH-591-contract.yaml"
    - "doc/changes/2026-12/2026-12-19--GH-591--spend-join-p95-load-robust/readiness-review/readiness-iter-1.md"
    - "doc/changes/2026-12/2026-12-16--GH-576--sync-resolve-front-matter-conflict/chg-GH-576-pm-notes.yaml"
    - "doc/changes/2026-12/2026-12-16--GH-571--fresh-lane-provisioning-build-bound/chg-GH-571-pm-notes.yaml"
    - "doc/changes/2026-12/2026-12-16--GH-545--queue-park-recovery-fence/chg-GH-545-pm-notes.yaml"
    - "doc/changes/2026-12/2026-12-15--GH-470--delivery-plan-amendments/chg-GH-470-pm-notes.yaml"
  contracts:
    - "packages/core/src/domain/spend-join.ts"
    - "tests/checks/spend-join-performance.test.ts"
    - "tests/checks/spend-join-determinism.test.ts"
    - "tests/behaviour/spend-performance.test.ts"
    - "tests/behaviour/metrics-read-cost.test.ts"
    - "tests/behaviour/action-read-cost.test.ts"
    - "tests/checks/privacy-performance.test.ts"
    - "tests/behaviour/projects-performance.test.ts"
    - "tests/conformance/dispatch/dispatch-parity-battery.test.ts"
  diagrams: []
  decisions: ["TDR-0081", "TDR-0094"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# TDR-0096: A CI Performance Gate over a Pure Product Fold Asserts a Deterministic Examination Count and Its Stated Budget on Process CPU Time, and Reports Wall Clock as a Reference — TC-SPEND-011 Gates at Most 160 000 Event-List Reads per Fold and CPU-Time p95 ≤ 2 000 ms at 10 000 Records over the Linear Spend Join

> **Traceability.** Change GH-591 (milestone M6: Efficient change delivery), a `fix` whose Definition-of-Ready round 1 (`readiness-review/readiness-iter-1.md`) returned READY with nine useful findings. RFIND-07 (`decision_capture`) found that contract DEC-01 introduces the repository's first CPU-time-gated budget and that DEC-05 offers the method to the GH-575 timing-budget family, and routed it here as a `system / precedent-setting` decision. The record is authored at the contract reopen, before any code of the change exists, from the contract at revision 2 (DEC-01, DEC-02, DEC-05, VFACT-02, VFACT-03, VFACT-05 and VFACT-07), the PM's brief, the readiness round's reproduction and this author's own reads. It adopts two of that round's findings into the decision: RFIND-01, that the examination count is scoped to one fold, and RFIND-03, that the fix rests on the count and the page, not on an elapsed-time figure under contention. Every line reference below was read on 2026-12-19 at the branch base `9ac2460e1`, where the product, test and page paths are byte-identical to the branch head; the two engine probes this author ran are named in the evidence table. It is `Proposed`; `decision_date` stays null until the owner accepts it at the GH-591 pull-request review. The record decides; it delivers nothing.

## Context

**The gate and the test.** The repository's aggregate gate is `pnpm check`, whose test step is `bun test` (TDR-0081, Context). TC-SPEND-011, in `tests/checks/spend-join-performance.test.ts`, is listed on the join's page as its bounded-fold check (`doc/spec/features/feature-cost-join.md:185`). As delivered it builds 10 000 records and 10 000 phase events, calls `joinSpendByRunId` three times, sorts the three `performance.now()` durations, takes the middle one as `p95`, and asserts it is at most 2 000 ms; it passes no timeout, so Bun's 5 000 ms default applies (`tests/checks/spend-join-performance.test.ts:7-18`). The budget it stands for is stated on two pages in two clauses: "p95 ≤ 500 ms at 1 000 captured records and ≤ 2 s at 10 000 in the reference environment; CI gates the bounded work (one verified read per family, one fold, no per-record re-reads, no network)" (`doc/spec/features/feature-spend.md:307`; the NFR-TOOL-003 Spend row at `doc/spec/nonfunctional.md:182`). The first clause is a latency figure for the reference environment. The second says what CI gates, and it is bounded work.

**The product.** `joinSpendByRunId` opens a loop over the records and, inside it, filters the whole event list once per record (`packages/core/src/domain/spend-join.ts:146-157`). At 10 000 records and 10 000 events that is about 100 000 000 examinations. Its page states the opposite: "The join is linear in the record count and the event count with no per-record re-read" (`doc/spec/features/feature-cost-join.md:177`). One call measures 794 to 862 ms on a quiet host (contract VFACT-02) and 0.92 to 1.36 s of CPU under load (`readiness-iter-1.md:39`): inside the 2 000 ms budget, and close enough to it that a loaded host carries any elapsed-time measurement over.

**The trigger.** Four changes recorded TC-SPEND-011 red in gate runs whose notes are dated 2026-12-15 to 2026-12-18, while neither the test nor the join had changed since 2026-12-01 (commit `d386325b2`, GH-434): GH-470, where it timed out at 7 137 ms against Bun's 5 000 ms default on a slow shared host (`chg-GH-470-pm-notes.yaml:37`); GH-545, at `p95=2888.64ms` under host load about 23 (`chg-GH-545-pm-notes.yaml:73`); GH-571, at 3 559 ms and then at `p95 8666.56ms` under shared-host load 13 to 16, passing when run alone (`chg-GH-571-pm-notes.yaml:82,94`); and GH-576, at `observed p95=2101.12ms budget=2000ms` in 6 574.84 ms under shared-host load about 11 to 12 with other gate batteries, and at 5.95 s on a targeted rerun (`chg-GH-576-pm-notes.yaml:100`). Each red turned the whole aggregate red for the change that carried it, and the notes record how each was answered: "TC-SPEND-011 passed on rerun" (`chg-GH-576-pm-notes.yaml:46`), a quality-gates run under `BUN_OPTIONS=--timeout=180000` (`chg-GH-571-pm-notes.yaml:82`), "timeout-lift accommodations" (`chg-GH-576-pm-notes.yaml:103`).

**The reproduction.** On this 16-CPU host the readiness round ran the suite as delivered: it passed in 3.42 s at a load average of 8.5 and failed `observed p95=2453.73ms budget=2000ms` in 6 474.69 ms beside eight sibling `bun test` and `pnpm typecheck` processes at load 11.6 to 16.3 (`readiness-iter-1.md:33`). The same round measured the two halves of the contract's method on a prototype: the base join trips a 160 000-read bound at read 160 001, after 16 complete records, while the indexed join reads the event list exactly 20 000 times per fold (`:37-38`); and the indexed join's p95 CPU was 32.76 ms at load 10.5 and 45.21 ms at load 16.3 (`:39`).

**The precedent is two lines, not one.** One line gates counted work and prints latency as a reference that is never asserted: `tests/behaviour/metrics-read-cost.test.ts` ("a printed latency reference that is never asserted", `:1-5`; "Reference only: never asserted as a timing gate", `:94,130`), `tests/behaviour/action-read-cost.test.ts` ("the bounded-work oracle is the CI gate and the wall-clock median is a reference measurement only", `:1-5`; `:65`), `tests/behaviour/spend-performance.test.ts` ("Wall-clock is measured as a non-gated reference", `:1-5`; counted calls at `:100-101`), and the Retro, Metrics and Ceremony rows of NFR-TOOL-003, which say in words that CI gates bounded work and never asserts wall-clock latency (`doc/spec/nonfunctional.md:181,183,188`). The other line gates absolute elapsed time with headroom or slack: the Status, Brief, Board and Blockers rows at 50 ms (`:169-173`), the privacy scan at 60 000 ms under a 120 000 ms timeout with best-of-five linearity ratios of at most 5 and 3 (`tests/checks/privacy-performance.test.ts:53-60,79-84,107-110,121-132`), TC-PROJ-037 at p95 ≤ 500 ms and ≤ 4 000 ms (`tests/behaviour/projects-performance.test.ts:93-94,147`) and TC-PARITY-003 at a 60 000 ms timeout (`tests/conformance/dispatch/dispatch-parity-battery.test.ts:142-146`). The second line is the one that went red: the GH-571 run that failed TC-SPEND-011 also failed TC-PROJ-037 at 638 ms and TC-PARITY-003 at its 60 s timeout (`chg-GH-571-pm-notes.yaml:82`).

**Why now.** No suite under `tests/` read `process.cpuUsage()` before this change: a search on 2026-12-19 finds it only in three forbidden-literal lists over coordinator and supervision modules (`tests/structure/coordinator-imports.test.ts:58`; `tests/structure/coordinator-no-cpu.test.ts:35`; `tests/structure/supervision-no-process-input.test.ts:35`). TC-SPEND-011 as GH-591 rewrites it is therefore the repository's first budget gated on CPU time, and contract DEC-05 offers the method to the GH-575 timing-budget family while declining to convert it here. The red recurs on every busy host day and is answered by reruns and timeout lifts, and a gate that is answered by rerunning is no longer a gate. A method about to be copied by a family should be a decision somebody can cite, with its limits written down.

## Problem Framing (Clarified)

**Three decision questions.**

1. **Measurement.** What may a CI gate assert about the cost of a pure product fold so that its verdict depends on the product and not on what else the host is doing, while the budget the documents state stays the budget?
2. **The product's cost.** Is the cost the gate measures the product's own, and where it is over budget on its merits, what is the fix that changes no behaviour?
3. **Precedent.** What does the answer decide for the other timing budgets, and what does it leave them?

**Root cause versus symptom, the measurement.** The symptom is a red gate on unchanged code. The gate is red: a "p95" of 2 101 to 8 667 ms against 2 000 ms. Why, with the code unchanged? Other gate batteries were running and the process was descheduled. Why does the gate see that? It measures elapsed time, which is the fold's compute plus everything the host did to the process while it ran. Why was it written that way? The page states a latency figure, and the test took the figure literally, although the same sentence says CI gates bounded work. Root cause: the instrument measures a quantity the product does not control. Two defects ride on it: three samples make one preemption the answer, and the runner's default timeout turns a slow host into a timeout rather than a verdict.

**Root cause versus symptom, the product.** The symptom is a join near the budget. The cause is in the code: a filter over the whole event list inside the record loop, against a page that says the join is linear. As delivered, nothing enforces that sentence: the only guard is a timing threshold, and the quadratic join passes it on a quiet host with room to spare.

**Cost and latency are different quantities.** The ticket asks to make the measurement of product cost robust under concurrent gate-battery load without weakening the stated budget, and to separate genuine product over-budget cost from host contention. Product cost is the compute the fold performs. Observed latency is that cost plus the host's interference. A budget on latency, measured under interference, measures the interference.

**What this decision is not.** It is not a licence to relax a budget: the 2 000 ms figure is asserted on every run. It is not a claim that CPU time is load-independent: it is load-robust, and D-2 says by how much. The contract's DEC-01 calls both of its assertions load-independent; this record keeps that word for the count, which no host can move, and calls the CPU-time assertion load-robust, because it rises a little with load.

**Scope of the claim.** The record states a rule for CI performance gates over pure product folds, applies it to one gate with numbers, records the product fix that makes it hold, and draws the boundary around the family. The numbers of the test, the page wording, the release boundary and the pins are the GH-591 contract's. It does not decide the gate-battery concurrency limit (GH-582), any CI workflow, `scripts/gate/**`, the other timing budgets, a gated assertion at the 1 000-record point (contract OQ-01 declines it), or the duplicate `TC-SPEND-011` case id in `tests/behaviour/spend-phase-fallback.test.ts` (readiness RFIND-08, routed to the PM).

## Constraints (Hard Requirements)

> **Table stakes:** no new dependency, package or tool; no change to the battery's composition, its concurrency (GH-582), the CI workflows, `scripts/gate/**`, the other timing budgets (TC-PROJ-037, TC-PARITY-003), prompts, commands or configuration; the gate stays inside `pnpm check`. Every alternative below keeps them, so they are not listed per constraint.

### C-1: The same verdict on an idle host and under the documented concurrent load

- **Statement:** With unchanged product code, TC-SPEND-011 returns the same verdict on an idle host and on the delivery host while other gate batteries run on it — the concurrent gate-battery load the ticket documents, observed at host load averages of about 11 to 23 on 16 CPUs. A red verdict names the product's work, never the host's scheduling of it.
- **Source:** AC (ticket GH-591: "make the measurement of product cost robust under concurrent gate-battery load"; contract AC-01, DEC-01) + readiness round 1 (RFIND-02, RFIND-07)
- **Verification:** test + demonstration (one recorded run of the suite under sibling gate-battery load at a recorded load average, beside a quiet-host run)
- **Negotiable:** no

### C-2: The stated budget keeps its figure and stays asserted

- **Statement:** The 2 000 ms bound at 10 000 records is asserted on every run of the gate. It is neither raised, nor dropped, nor exchanged for a ratio or a minimum. The 500 ms figure at 1 000 records stays a documented reference-environment statement.
- **Source:** AC (ticket GH-591: "without weakening the stated budget"; contract NG-04, OQ-01) + prior decision (the two page statements cited in Context)
- **Verification:** test (the asserted figure) + code review (the figure in the test equals the figure on the three pages)
- **Negotiable:** no

### C-3: A regression in the product's cost fails on an idle host, on the first run

- **Statement:** A super-linear join fails on the examination count with no timing involved, and a linear join whose cost exceeds the budget fails on CPU time. Neither needs a rerun, a quiet host or a second run to be seen, and the delivered quadratic join is red.
- **Source:** AC (ticket GH-591: "separate genuine product over-budget cost from host contention and fix it on its merits"; contract AC-03, PROOF-01 and its base-red leg) + spec (`doc/spec/features/feature-cost-join.md:177`)
- **Verification:** test (the base quadratic join is red on the count after 16 records) + code review (the CPU-time assertion's message names the observed value and the budget)
- **Negotiable:** no

### C-4: The gate's own runtime is bounded and survives a loaded host

- **Statement:** The test declares its own timeout, so that collecting the sample series cannot end the test through the runner's default. A count failure is reported as soon as the bound is crossed, without waiting for the sample series.
- **Source:** AC (the observed timeouts at Bun's default: `chg-GH-470-pm-notes.yaml:37`; `chg-GH-576-pm-notes.yaml:100`) + internal standard (gate integrity: a red is a verdict about the product, not an artifact of the runner)
- **Verification:** test + demonstration (the loaded-host run of C-1 ends in a verdict, not a timeout)
- **Negotiable:** no

### C-5: Elapsed time stays visible, and the method is stated where the budget is

- **Statement:** Wall-clock p95 is measured and printed on every run and never asserted. The test's header states the method, the sample count, the budget and the reference policy. The three performance-budget pages state the same method and the retained budget.
- **Source:** AC (ticket GH-591 acceptance criterion 2; contract AC-02, DEC-03) + internal precedent (the read-cost suites print a latency reference: `tests/behaviour/metrics-read-cost.test.ts:96,132`)
- **Verification:** test (the doc-conformance pin, contract TC-03) + code review (the header)
- **Negotiable:** no

### C-6: Measuring and fixing change no product contract

- **Statement:** The instrument is test-side. `joinSpendByRunId` keeps its exports, signatures, result contract and pure-domain imports, and the indexed join returns byte-identical output for identical input: candidate identity dedupe, ambiguous and missing order, unattributed order, sorted entries and totals.
- **Source:** AC (contract AC-03, API-1, NG-03) + internal standard (the export and domain-purity pins, `tests/structure/content-inventory.test.ts` and `tests/structure/spend-imports.test.ts`)
- **Verification:** test (the spend-join behaviour, determinism, privacy and bounds suites, and the semantic-equivalence case) + code review
- **Negotiable:** no

## Decision Drivers

**Technical drivers (ranked):**

1. **Faithful measurement.** Among the options that pass the constraints, prefer the metric that moves when the product's cost moves and stays still when only the host's scheduling moves.
2. **A count before a clock.** Where a property can be counted, count it. A count has no variance, no warm-up and no percentile to argue about.
3. **Least mechanism.** Prefer what the pinned runtime already provides — `process.cpuUsage()`, `performance.now()` and Proxy traps on Bun 1.4.4 — over a harness, a dependency or a reserved runner.

**Operational drivers:**

4. **A red that can be trusted.** A gate that goes red on unchanged code is answered by reruns and timeout lifts; the notes in Context record both. Prefer a gate whose red is always about the product.
5. **Cheap failure.** A regression should report in milliseconds with a number in its message, not after a sample series or a 28 to 65 minute battery.
6. **Solo-maintainer cost.** One method, stated once, readable in one test file; a reader can restate the gate in two sentences.

**Business drivers:**

7. **A precedent worth citing.** The family change should find a rule with its limits written down, not a number to copy.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, per GH-591 readiness round 1 (RFIND-07 routes the first CPU-time-gated budget to a system record) and the PM's brief, which fixes the decision, its alternatives and its boundaries.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-591 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@pm` (the ticket intake and the remediation receipt); `@contract-author` (contract revision 2: DEC-01 to DEC-05, OQ-01, AC-01 to AC-04, VFACT-01 to VFACT-10, PROOF-01 to PROOF-04); `@readiness-reviewer` (round 1: the loaded-host failure, the count's trip point, the prototype's CPU under load and the process-wide scope of `process.cpuUsage()`, each by execution); `@decision-advisor` (repository analysis and this record).
- **Required reviewers:** `@reviewer`; the human owner at the GH-591 pull-request review. No `@decision-critic` pass is commissioned: this is an R2 record whose load-bearing facts are delivered tests, delivered source, four changes' own records, the readiness round's execution and two probes this author ran, and the change's own gate and review read the record. If the owner or reviewer treats the family precedent as R3, an independent challenge is owed at the pull-request review and is **not claimed here**.
- **Performers:** GH-591 PH-01 (the linear join and its semantic-equivalence case), PH-02 (the TC-SPEND-011 rewrite and one recorded loaded-host run), PH-03 (the three pages) and PH-04 (the pin and the changeset); `@pm` revises the contract to cite this record and lands the record and its index row through the commit primitive.
- **Informed:** developers and lanes running `pnpm check`; the authors of the other timing budgets and of GH-582; future authors of a performance gate over a pure fold.

**Type and rigor note.** TDR. The question is how a test measures cost and what a pure fold's join does inside it: build and test tooling and an implementation approach inside the delivered architecture, with no structure, boundary, contract or record kind added. The caller fixed the type; where ADR and TDR would both fit, the tie-breaker's ADR preference at `blast_radius ≥ team` applies only to an architecture question, and this is not one. It is **R2, not R1**: it sets the pattern a family is offered to copy, it changes what a red aggregate means for every lane in this repository, and the ticket's own requirement — the same verdict without a weakened budget — is a pair of constraints that alternatives must be screened against. It is **not R3**: it reverses by editing one test file and by supersession, it writes no durable byte, it adds no dependency, and its one uncertainty, CPU time under load, is measured and disclosed rather than decided away. `blast_radius` is `team` because every lane's battery inherits the gate's meaning; `reversibility` is `easy` because nothing outlives the test.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| TC-SPEND-011 as delivered asserts the middle of three elapsed-time samples as "p95" against 2 000 ms, under Bun's default timeout. | FACT | `tests/checks/spend-join-performance.test.ts:7-18` | There would be no load-sensitive gate to decide about. | High |
| Neither the test nor the join changed between 2026-12-01 and the four observed failures. | FACT | `git log` over both paths on 2026-12-19: last commit `d386325b2` (2026-12-01, GH-434) | A product change, not the host, would explain the reds, and D-3 would be a different fix. | High |
| `joinSpendByRunId` filters the whole event list inside the record loop. | FACT | `packages/core/src/domain/spend-join.ts:146-157` | D-3 would fix a cost that does not exist. | High |
| The pages state a linear join, a latency figure for the reference environment, and that CI gates bounded work. | FACT | `doc/spec/features/feature-cost-join.md:177`; `doc/spec/features/feature-spend.md:307`; `doc/spec/nonfunctional.md:182` | Moving the gated metric would weaken a latency gate the pages promise. | High |
| TC-SPEND-011 went red on unchanged code in four changes' gate runs: 7 137 ms (a timeout at Bun's 5 000 ms default), p95 2 888.64 ms at load about 23, 3 559 ms and p95 8 666.56 ms at load 13 to 16 (passing alone), p95 2 101.12 ms in 6 574.84 ms at load about 11 to 12 and 5.95 s on a targeted rerun; TC-PROJ-037 and TC-PARITY-003 went red in the same runs. | FACT (the four changes' own records; not re-run by this author) | `chg-GH-470-pm-notes.yaml:37`; `chg-GH-545-pm-notes.yaml:73`; `chg-GH-571-pm-notes.yaml:82,94`; `chg-GH-576-pm-notes.yaml:46,100` | C-1 would address a rarer or a smaller problem. | High |
| On this 16-CPU host the delivered suite passed in 3.42 s at load 8.5 and failed `observed p95=2453.73ms budget=2000ms` in 6 474.69 ms beside eight sibling `bun test` and `pnpm typecheck` processes at load 11.6 to 16.3. | FACT (the readiness reader's execution) | `readiness-iter-1.md:33` | The red would not be tied to sibling processes. | High |
| The base join trips a 160 000-read bound at read 160 001, after 16 complete records; the indexed join reads 20 000 per fold, 400 000 over 20 folds. | FACT (the reader's execution; the arithmetic is this author's) | `readiness-iter-1.md:37-38` | The count would not discriminate, or would fail the correct join (RFIND-01). | High |
| The linear prototype's p95 CPU was 32.76 ms at load 10.5 and 45.21 ms at load 16.3, and 67.11 ms with the Proxy; the base measured 0.92 to 1.36 s of CPU under the same load. | FACT (the reader's execution, on a prototype built as the contract specifies; the delivered code does not exist yet) | `readiness-iter-1.md:39` | D-2's margin argument would be unmeasured. | High |
| 600 seeded fixtures give byte-identical output, base against indexed, including records that share a runId and runIds named `__proto__` and `constructor`. | FACT (the reader's execution) | `readiness-iter-1.md:40` | D-3 would be a behaviour change. | High |
| `process.cpuUsage()` in Bun 1.4.4 returns user and system microseconds; a worker's 400 ms spin counted 423 ms while the main thread slept; `bun test` runs its files sequentially in one process. | FACT (the reader's execution) | `readiness-iter-1.md:41`; contract VFACT-07 | D-2 would misstate the metric's scope. | High |
| A pure single-threaded loop of 8 000 000 iterations measures 62.2 ms of CPU against 62.0 ms by `Date.now()` and 62.2 ms by `performance.now()`; across ten fixed loops the two clocks agree. | FACT (executed by this author, `bun -e`, 2026-12-19, load average 4.7 on 16 CPUs) | References, probe 1 | On a quiet host CPU time would not stand for the fold's latency, and C-2's same figure would not hold. | High |
| A child process that spins 300 ms leaves its parent's `process.cpuUsage()` 1.0 ms higher over a 305 ms wait. | FACT (executed by this author, the same probe) | References, probe 2 | The rule would extend to work that spawns, and D-2's scope limit would be unnecessary. | High |
| No suite under `tests/` reads `process.cpuUsage()`; the only matches are forbidden-literal lists. | FACT (search on 2026-12-19) | `tests/structure/coordinator-imports.test.ts:58`; `tests/structure/coordinator-no-cpu.test.ts:35`; `tests/structure/supervision-no-process-input.test.ts:35` | This would not be the first CPU-time-gated budget, and the family might already have a precedent. | High |
| Those scans forbid CPU reads in coordinator and supervision product modules, whose verdicts are decided by artifacts alone; their roots are the coordinator modules under two core tiers and five supervise modules. | FACT | `tests/structure/coordinator-no-cpu.test.ts:1-9,17`; `tests/structure/supervision-no-process-input.test.ts:1-5,18-24` | A test reading its own process's CPU would contradict a standing prohibition. | High |
| One line of precedent gates counted work and prints a latency reference it never asserts: metrics, action and the spend fold's TC-SPEND-024; the Retro, Metrics and Ceremony rows say so in words. | FACT | `tests/behaviour/metrics-read-cost.test.ts:1-5,94,96,130,132-135`; `tests/behaviour/action-read-cost.test.ts:1-5,65`; `tests/behaviour/spend-performance.test.ts:1-5,100-101`; `doc/spec/nonfunctional.md:181,183,188` | The chosen method would be a new direction rather than the paved road. | High |
| Another line gates absolute elapsed time with headroom or slack: Status, Brief, Board and Blockers at 50 ms; the privacy scan at 60 000 ms under a 120 000 ms timeout with best-of-five ratios of 5 and 3; TC-PROJ-037 at p95 ≤ 500 ms and ≤ 4 000 ms; TC-PARITY-003 at a 60 000 ms timeout. | FACT | `doc/spec/nonfunctional.md:169-173,185`; `tests/checks/privacy-performance.test.ts:53-60,79-84,107-110,121-132`; `tests/behaviour/projects-performance.test.ts:93-94,147`; `tests/conformance/dispatch/dispatch-parity-battery.test.ts:142-146` | The repository would already follow one rule, and Context's precedent statement would be too strong. | High |
| The aggregate's CI authority is the `ts-aggregate` job on a hosted runner under a head-keyed concurrency group; the lane also runs the battery on the delivery host, where the observed reds occurred. | FACT | `.github/workflows/ci.yml:19-21,494-496`; the four pm-notes of the trigger row ("shared host") | The documented load would be a CI-runner load, and a runner-side remedy would be the family's question. | Medium |
| TDR-0081 D4 keeps the battery's per-file duration target report-only, and its revisit trigger asks to re-decide C-4 when a hard over-budget gate failure is proposed. | FACT | `doc/decisions/TDR-0081-gate-battery-duration-and-affected-selection.md:107-112,271-275` and its `revisit_triggers` | This record would contradict a standing rule about what may fail the battery. | High |
| The concurrent load the ticket documents is sibling gate batteries and typechecks on the same 16-CPU delivery host. | ASSUMPTION (the ticket comment is the document and this author did not read it; the contract's VFACT-02 carries its figures and the reader saw the sibling processes) | contract VFACT-02; `readiness-iter-1.md:33,47` | The reference load named in the test header would describe the wrong neighbour. | Medium |
| GH-575 moved read-cost bounds to counted reads and bytes and names the timing-budget family; GH-582 is the gate-battery concurrency limit. | ASSUMPTION (the PM's brief and contract DEC-05, NG-01 and NG-02; neither change has a folder or a commit in this checkout on 2026-12-19) | the PM's brief; `chg-GH-591-contract.yaml:34-35,75` | The family this record is offered to would be named wrongly; D-4's boundaries would still hold. | Medium |
| An idle-host figure for either join. | TO-CONFIRM (this host's load never fell below 7 during the readiness round) | `readiness-iter-1.md:47` | Every "idle" figure in this record is a quiet-load observation, and C-1's idle half rests on argument until a quiet-host run is recorded. | - |
| The delivered test's verdict under load. | TO-CONFIRM (the delivered code does not exist and no loaded-host run is recorded) | contract PROOF-01; readiness RFIND-02 | C-1 would be undemonstrated at merge; PH-02 records the run. | - |
| Whether `process.cpuUsage()` keeps these semantics on the next pinned Bun. | TO-CONFIRM | `.bun-version` (1.4.4) today; a re-run of the two probes on any version move | A runtime change could make the gated figure thread-scoped or child-inclusive with no test changing. | - |

The facts that carry this decision are read in one test, one source file, two pages and one non-functional table, four changes' pm-notes and two records; most of the measured rows are the readiness round's execution, and two are this author's probes. The ticket's comment, GH-575 and GH-582 are disclosed as assumptions because this checkout cannot show them. What no one has yet measured — an idle host and the delivered test — is `TO-CONFIRM`, each with an owner below, not waived.

## Mental Models & Techniques Used

- **First principles.** What is a performance gate for? To answer one question: did the product's cost change? Everything in the measured quantity that the product does not control is noise the gate cannot act on. Elapsed time is the fold's compute, plus cache and clock effects, plus the time the host ran something else. The first term is the product's. The third is the largest, and it is the one that moved.
- **5 Whys.** The gate is red. Why? Two to nine seconds against two. Why, with unchanged code? Sibling batteries were running. Why does the gate see them? It measures elapsed time. Why was it written that way? A latency figure was taken literally beside a sentence that says CI gates bounded work. Root cause: the instrument measures what the product does not control.
- **Inversion.** What would make a gate flaky? Measure something the product does not control; take so few samples that one preemption is the answer; leave the runner's default timeout on a test that needs seconds; count once across a whole sample series, so a correct join fails at sample nine (RFIND-01); let the test's own instrument into the gated figure. Each is a constraint or a named open question.
- **Second-order thinking.** A gate that fails on contention teaches reruns and timeout lifts, and the next red, a real one, gets the same answer. And fixing only the measurement would leave a quadratic join that passes on CPU time with a margin of about two: the measurement fix would hide the product problem the ticket asks to fix on its merits.
- **Validity before reliability.** The delivered gate was unreliable under load because it was invalid for the question: it measured the host. CPU time is valid for a pure fold's cost and the count for its shape; the verdict's reliability then follows from the count exactly and from CPU time approximately.
- **Systems thinking.** The battery is one of several batteries on one host, and its verdict is a property of that system unless the measured quantity is closed to it. GH-582 bounds the load from the host's side; this record closes the gate to it.
- **Opportunity cost.** A reserved quiet runner costs a runner and a second battery place, and still leaves the lane's own battery exposed. A count and a clock cost nothing the runtime does not already provide.
- **KISS.** Two assertions, one printed line, one timeout, one header.
- **Reversibility.** One test file returns to an elapsed-time gate and one commit reverts the index edit; nothing durable changes.

## Alternatives Considered

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails · — outside the alternative's reach. Every constraint is `negotiable: no`, so no driver score rescues a failing option.

| | C-1 same verdict | C-2 budget kept and asserted | C-3 regression fails idle | C-4 bounded, survives load | C-5 elapsed visible, method stated | C-6 contract unchanged |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 elapsed-time threshold, unchanged | ❌ | ✅ | ❌ | ❌ | ✅ | ✅ |
| ALT-1 raise the bound | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |
| ALT-2a minimum of n elapsed samples, same figure | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| ALT-2b ratio only (N against 2N) | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |
| ALT-3 out of the per-change battery | ✅ | ✅ | ❌ | — | ✅ | ✅ |
| ALT-4 the examination count alone, time printed | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ |
| ALT-5 selected: the count and the budget on CPU time, elapsed time printed | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

### Alternative 0 — Do Nothing: Keep the Elapsed-Time Threshold

- **Eligibility:** Not eligible (fails C-1, C-3 and C-4).
- **Summary:** TC-SPEND-011 keeps asserting that the middle of three elapsed-time samples is at most 2 000 ms, under the runner's default timeout.
- **Constraint compliance:** Passes C-2 (the figure is asserted), C-5 (the elapsed value is in the failure message) and C-6. Fails C-1: four changes and the readiness round measured the verdict moving with the host and not with the code. Fails C-3: the delivered quadratic join passes on a quiet host at 794 to 862 ms, so the cost regression its own page contradicts is invisible exactly where a gate should see it. Fails C-4: the test timed out at Bun's 5 000 ms default on a slow host and at 5.95 s on a targeted rerun.
- **Driver fit:** Serves 3 and 6; fails 1, 2, 4 and 5.
- **Pros:** No file changes.
- **Cons:** The red recurs on every busy host, and it is answered by reruns and timeout lifts.
- **Why rejected:** It is the defect.

### Alternative 1 — Raise the Bound

- **Eligibility:** Not eligible (fails C-1, C-2 and C-3).
- **Summary:** Keep elapsed time and move the threshold up, to 4 000 ms or more, with a longer timeout.
- **Constraint compliance:** Fails C-2 by definition: the stated budget is raised. Fails C-1: no fixed elapsed-time bound is closed to load. The same unchanged code measured 2 101, 2 889, 3 559 and 8 667 ms on four busy-host runs, so a bound clear of the worst observation is more than four times the budget, and a busier host is over it again. Fails C-3: at that height a product regression of two or four times passes on a quiet host. Passes C-4 with a raised timeout, and C-5 and C-6.
- **Driver fit:** Serves 3 and 6 only.
- **Pros:** One number changes.
- **Cons:** It buys quiet by making the gate blind, and it buys less quiet than it appears to.
- **Why rejected:** The ticket forbids it in so many words, and the evidence shows there is no height at which it stops.

### Alternative 2 — Best-of-n and Ratio Slack (the privacy-performance pattern)

- **ALT-2a, the minimum of n elapsed samples against the same figure.** *Not eligible (fails C-1 and C-2).* Taking the minimum of five samples keeps one preempted sample from failing a test, which is what the privacy scan's linearity gates use it for (`tests/checks/privacy-performance.test.ts:79-84`). It does not remove the load term from each sample, only the worst of it: the minimum of elapsed samples still contains the time the process was descheduled inside that sample, so it is a smaller number, not a load-independent one, and no measurement shows it clears 2 000 ms under the documented load (the middle of three samples was still 3 058 ms on a targeted rerun at load about 16, `chg-GH-571-pm-notes.yaml:82`). And a minimum is not a p95: asserting that the best of five is at most 2 000 ms where the page says p95 asserts a weaker statement under the same number.
- **ALT-2b, a ratio only.** *Not eligible (fails C-1, C-2 and C-3).* An N-against-2N ratio tests shape, not cost. A linear regression at five times the constant passes; no stated budget is asserted at all; and ratios of elapsed time still move with load, which is why the privacy gates need slack of 5 and 3 for a doubling of input (`:84,110`). The count answers the same question without a clock: 100 000 000 reads against 160 000.
- **Driver fit:** Serves 3 and 6; weak on 1, 2 and 4.
- **Pros:** No new metric; the pattern already exists in the battery.
- **Cons:** It narrows the load window without closing it, and it pays for the narrowing with the budget's meaning.
- **Why rejected:** Best-of-n is the right tool for a linearity ratio and the wrong one for a stated p95. The selected alternative keeps the useful part — the nearest rank at twenty samples tolerates one slow sample — and removes the load term instead of hiding it.

### Alternative 3 — Move the Gate out of the Per-Change Battery

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Run TC-SPEND-011 in a scheduled performance job on a quiet runner, or print its figure in the battery and assert nothing.
- **Constraint compliance:** A quiet runner satisfies C-1 and C-2 there, and the printed variant satisfies C-5 trivially. Both fail C-3: the change's own gate no longer sees the product's cost, so a regression lands and is found later, by a job nobody blocks on. The printed variant also fails C-2, because nothing asserts the budget, and it is the hard-over-budget reversal TDR-0081's revisit trigger asks to re-decide. The scheduled form passes C-4 to C-6 at the price of a second battery place.
- **Driver fit:** Serves 4 and 6 inside the battery; fails 5 and 7.
- **Pros:** The per-change battery loses a load-sensitive test.
- **Cons:** The budget stops guarding the change; a runner is reserved for one test; and the other timing budgets stay in the battery and stay load-sensitive, so a busy host still turns the aggregate red without TC-SPEND-011's share.
- **Why rejected:** It trades a gate for a report. The ticket asks for a measurement of product cost, not for the gate's removal.

### Alternative 4 — The Examination Count Alone, Time Printed

- **Eligibility:** Not eligible (fails C-2 and C-3).
- **Summary:** Assert the count and print CPU time and elapsed time; the 2 000 ms figure becomes a reference.
- **Constraint compliance:** Passes C-1 by construction and C-4 to C-6. Fails C-2: the stated budget is asserted nowhere, so the retained figure is a number in a comment. Fails C-3's second clause: the count bounds shape, not cost. A linear join that reads the list eight times instead of twice passes at four times the work, and so does a slower constant.
- **Driver fit:** Best on 2 and 5; fails 1 and 7.
- **Pros:** Fully deterministic; no clock in the verdict at all.
- **Cons:** It gives up the budget to get there.
- **Why rejected:** The count is necessary and not sufficient. It cannot see cost, and the ticket requires the budget to stay.

### Alternative 5 — Selected: The Examination Count and the Budget on Process CPU Time, Elapsed Time Printed

- **Eligibility:** Eligible (passes C-1 to C-6).
- **Summary:** One gate, two assertions and one printed reference. A test-side Proxy counts the event-list reads of one fold against 8 × (records + events). The 2 000 ms budget is asserted as the nearest-rank p95 of process CPU time over twenty folds. Wall-clock p95 over the same folds is printed and never asserted. The test declares a 60 000 ms timeout and states its method in its header.
- **Constraint compliance:** C-1 by the count, which no load moves, and by CPU time, which excludes descheduling and sits at least forty times under the budget on the linear join under load (45.21 ms against 2 000 ms). C-2 by asserting the same 2 000 ms figure on every run and leaving the 500 ms figure at 1 000 records documented. C-3 by a count that fails on the quadratic join in milliseconds and a CPU-time bound that fails an over-budget linear join. C-4 by a declared timeout and a count that fails before any sample is needed. C-5 by a printed wall-clock p95, a header and three pages stating the method. C-6 by a test-side instrument and a join whose output is byte-identical.
- **Driver fit:** Best on 1, 2, 4, 5 and 7; good on 3 and 6.
- **Pros:** The verdict is closed to the host by two independent supports; the gate is stronger on a quiet host than the one it replaces, because two assertions stand where one did; and the budget keeps its figure and its pages.
- **Cons:** CPU time is process-wide and still rises a little with load; elapsed time is no longer gated; the count sees one dimension of the input.
- **Why chosen:** It is the only alternative that keeps the budget asserted, closes the verdict to the host, and catches both regressions the ticket names.

## Decision

- **Decision:** Alternative 5, in D-1 to D-4. The rule is D-1, its limits are D-2, the product fix that makes it hold is D-3, and TC-SPEND-011's numbers, the family and the boundaries are D-4.
- **Rationale (tied to drivers):** It is the faithful measurement (driver 1): the count and CPU time each move when the fold's work moves and stay still, or nearly so, when the host's scheduling moves. It puts a count before a clock (driver 2), so the regression that matters most is decided without timing. It uses three facilities the pinned runtime already provides (driver 3). Its red is about the product on every host (driver 4), it reports in milliseconds (driver 5), it is one method in one file (driver 6), and it leaves the family a rule with its limits written down (driver 7).
- **Decider:** The human owner, at the GH-591 pull-request review. This record is `Proposed` and grants no authority until then.
- **Conditions for revisit:** The `revisit_triggers` of the front matter; the first is a red on CPU time under the count, or a verdict that differs between an idle and a loaded host.

### D-1: The rule — what a CI performance gate over a pure product fold asserts

A CI performance gate over a pure product fold — a deterministic, in-memory fold that performs no I/O, spawns no process and waits on nothing outside itself — asserts two facts on every run and reports one reference.

1. **A deterministic examination count.** The product's examinations of its input are counted through a test-side instrument and bounded by a stated multiple of the input size, so that a super-linear regression fails on the count alone, on any host, in milliseconds. The count is scoped to one unit of work: the counter is reset, or the instrument re-created, before each fold, so the bound is a per-fold bound and never a bound over a sample series.
2. **The stated budget on process CPU time.** The budget value the performance-budget pages state is asserted, unchanged, as the nearest-rank p95 of process CPU time over a fixed number of samples, read from `process.cpuUsage()` around the product call. For a pure fold, process CPU time is the product's own compute, and what a loaded host adds to elapsed time — the time the process is not running — is absent from it.
3. **Elapsed time as a reference.** Wall-clock p95 over the same samples is measured and printed on every run and never asserted. It stays visible to anyone who reads the gate's log; it does not decide the verdict.

Two measurement rules travel with the rule. **The gate measures the product, so the instrument's own cost is not product cost:** the CPU-time samples time the product's call, or the test's header says that the gated figure includes the instrument. **The test bounds its own runtime:** it declares a timeout large enough that a product at its delivered cost collects its samples well inside it on a loaded host, so a slow host yields a verdict and not a timeout.

| What happens during the fold | Examination count | Process CPU time | Elapsed time |
|---|---|---|---|
| The product examines the input more often | rises | rises | rises |
| A super-linear join replaces a linear one | fails, at a fixed read | rises, load-dependent | rises, load-dependent |
| Sibling processes keep the CPU busy | unchanged | rises a little (cache, clocks) | rises, by the descheduled time |
| Garbage collection or a worker thread runs in the process | unchanged | rises (process-wide) | rises |
| A child process does the work | unchanged | unchanged (not counted) | rises |
| The test's own Proxy instruments the input | is what it counts | rises (the Proxy's cost) | rises |

### D-2: What process CPU time establishes, and what it does not

1. **It is the product's own compute.** For a pure fold in one thread, CPU time is what the fold costs the CPU, and on an uncontended host it equals elapsed time: a single-threaded loop of 8 000 000 iterations measured 62.2 ms of CPU against 62.0 to 62.2 ms elapsed (this author's probe). This is what lets the same figure, 2 000 ms, keep its meaning when the gated metric moves (C-2).
2. **It is load-robust, not load-independent.** CPU time still rises under load, through cache and memory contention, shared execution units and lower clock rates: the linear prototype measured 32.76 ms at load 10.5 and 45.21 ms at load 16.3, and the quadratic base 795 to 868 ms on a quiet host and 0.92 to 1.36 s under load (`readiness-iter-1.md:39`; contract VFACT-02). **The same-verdict property therefore has two supports, and this record names both:** the count, which no load can move, and the margin between the measured cost and the budget, which D-3 creates. A budget converted to this method with a margin of two would be as fragile as the elapsed-time gate it replaced.
3. **It is process-wide.** `process.cpuUsage()` in Bun 1.4.4 counts every thread of the process: a worker's 400 ms spin was counted as 423 ms while the main thread slept (`readiness-iter-1.md:41`). Garbage collection, JIT and runtime threads that run during a sample are attributed to it. `bun test` runs its files sequentially in one process, so no sibling test runs inside a sample.
4. **It is per process.** A child's CPU is not counted: a child that spun 300 ms left its parent's CPU time 1.0 ms higher over a 305 ms wait (this author's probe). Work that spawns is invisible to this metric.
5. **Alone, it is logically weaker than an elapsed-time assertion at the same figure**, because one thread cannot spend more CPU than elapsed time: every run that passes an elapsed-time gate passes a CPU-time gate at the same number. The count is what makes the new gate stronger than the one it replaces on a quiet host: two independent assertions where there was one, and the first fails in milliseconds.
6. **The scope follows.** The rule is for pure, in-process folds. It does not extend to work that waits, spawns or reads outside the process, and a budget over such work needs its own decision.

### D-3: The fix on its merits — the join becomes linear (contract DEC-02)

`joinSpendByRunId` builds one `Map` from `event.runId` to its events by iterating `input.events` once in input order before the record loop, and inside the loop filters the record's bucket instead of the whole list. Candidate identity (`phase:<phase>:<runId>`, `gate:<gateSet>:<runId>`) and the per-record dedupe, ambiguous and missing order, unattributed order, sorted entries, totals, the `reportPhases` divergence logic and every export are unchanged; 600 seeded fixtures give byte-identical output base against indexed (`readiness-iter-1.md:40`).

The fix belongs to this decision for three reasons. The count fails on the quadratic join by construction, after 16 records, so a gate with the count cannot be green until the join is what its page already says it is. Without the fix the CPU-time assertion alone would pass on the base with a margin of about one and a half to two (0.92 to 1.36 s against 2 000 ms), which load can consume, so the method would not deliver C-1. And the premise for the fix is the count and the page, not an elapsed-time figure under contention: about 100 000 000 examinations stand against a bound of 160 000, and a sentence on the cost page says the join is linear (readiness RFIND-03).

### D-4: TC-SPEND-011's numbers, the reference points, the family and the boundaries

**The numbers (contract DEC-01, AC-01, API-2).** The fixture is 10 000 records and 10 000 phase events.

- *Examination count.* At most 8 × (records + events) = 160 000 numeric-index reads of the event list **per fold**, asserted together with `join.basis.attributed === 10 000`. The linear join reads 20 000; the base trips at read 160 001, after 16 complete records. Twenty folds read 400 000, so a counter shared across the series would throw at sample nine on the correct join; the count is per fold (readiness RFIND-01).
- *Budget.* CPU-time p95 at most 2 000 ms over 20 samples from `process.cpuUsage()`, nearest rank at index 18 (`Math.ceil(0.95 × 20) − 1`), so one slow sample in twenty is tolerated and a cold first sample does not fail the gate. The failure message names the observed CPU p95, the wall p95, the sample count and the budget.
- *Reference.* Wall-clock p95 over the same samples by `performance.now()`, printed on every run.
- *Timeout.* 60 000 ms, declared by the test.
- *Header.* The method, the sample count, the budget and the reference policy.

Whether the bound fold is one of the twenty timed samples or a fold of its own is the contract's PH-02 to pin. Either is consistent with this record under D-1's measurement rule: the linear prototype measured 45.21 ms of CPU without the Proxy and 67.11 ms with it (`readiness-iter-1.md:39`), so a gated figure taken through the Proxy is the product's cost plus about half, and the header has to say so if that is what is gated.

**The reference points.** The 1 000-record 500 ms figure stays a documented reference-environment statement and is not gated by this suite (contract OQ-01). The fold's bounded work is gated at both points by TC-SPEND-024 (`tests/behaviour/spend-performance.test.ts:100-101`).

**The family.** This record binds one gate. TC-PROJ-037 (p95 ≤ 500 ms and ≤ 4 000 ms over real checkouts) and TC-PARITY-003 (a 60 000 ms timeout over sixty composed runs) stay as they are and stay load-sensitive, so a busy host can still turn the aggregate red on their account. A family change that wants this method cites this record and decides each budget in five steps: whether the budget is over a pure in-process fold, since work that waits, spawns or reads outside the process is not measured by process CPU time; which input examinations bound the work linearly, and at what multiple; what the CPU-time p95 is under the documented load, and whether the margin to the budget is large enough to carry the load — where it is not, the budget is re-decided on its merits, and never the metric; that elapsed time stays printed and the timeout declared; and that the count is scoped per unit of work. A budget copied from TC-SPEND-011 without those five answers inherits the method's limits without its margin.

**The boundaries.** No change to the gate-battery concurrency limit (GH-582), the CI workflows, `scripts/gate/**`, the other timing budgets, the product's command surface, state records, schemas, configuration, prompts or command definitions (contract NG-01 to NG-05). The gate stays inside `pnpm check`. TDR-0081 D4 keeps the battery's per-file duration target report-only: this record governs a different object, a product budget asserted inside its own test; it adds no battery execution, turns no report value into a verdict, and TDR-0081 is not amended. The CI authority for the aggregate stays the `ts-aggregate` job under its head-keyed concurrency group (TDR-0094 C-6).

**The pages and the index.** The contract's PH-03 reconciles the three pages (contract DEC-03, API-3); this record changes no page. `doc/decisions/00-index.md` carries one row and one paragraph for this record, in the commit that lands it. The index is a second file: this author wrote its row and its paragraph and, at the PM's request, applied both; the PM declares both paths in the contract and lands both through the commit primitive.

**Reversal.** Returning TC-SPEND-011 to an elapsed-time gate is an edit to one test file, made by supersession of this record; the join's index reverts with the PH-01 commit; and the pages return with PH-03's. Nothing durable changes in either direction.

### Constraint Compliance Attestation

The chosen alternative (ALT-5) satisfies every constraint C-1 to C-6. No accepted-risk exception is taken and no constraint is knowingly violated.

| Constraint | Attestation |
|---|---|
| C-1 | The count is a property of the code and no host load moves it; CPU time excludes the time a loaded host deschedules the process, and on the linear join it sits at least forty times under the budget (32.76 to 45.21 ms measured at load 10.5 to 16.3, against 13.33 ms on a quiet host). The loaded-host half is demonstrated by the run PH-02 records and the idle half by the first quiet-host run (Unresolved Questions). |
| C-2 | The 2 000 ms figure is asserted as the CPU-time p95 on every run, with no raise, ratio or minimum; the 500 ms figure at 1 000 records stays on the pages as a reference-environment statement, and the figure in the test is pinned to the figure on the pages by the doc-conformance case. |
| C-3 | The delivered quadratic join is red on the count at read 160 001, with no timing involved; a linear join over the budget is red on CPU time on any host; and neither verdict depends on a rerun. |
| C-4 | The test declares a 60 000 ms timeout, so the runner's default cannot end it; the count fails as soon as the bound is crossed, before any sample is needed. |
| C-5 | Wall-clock p95 is printed on every run and asserted nowhere; the header states the method, the sample count, the budget and the reference policy; the three pages state the same method and the retained budget. |
| C-6 | The Proxy wraps the input on the test side; `joinSpendByRunId` keeps its exports, signatures and result contract, and the indexed join is byte-identical on 600 seeded fixtures and on the semantic-equivalence case. |

## Trade-offs & Consequences

### Positive Outcomes

- The verdict is the same on an idle and on a loaded host: by construction on the count, and by a margin of at least forty times on CPU time under load.
- On a quiet host the gate is stronger than the one it replaces: two assertions stand where one did, and the sentence "linear … with no per-record re-read" is enforced by a count instead of contradicted by the code.
- A super-linear regression reports in milliseconds, with the read count in its message, not after a sample series or a battery.
- The budget keeps its figure and its pages, and elapsed time stays visible on every run.
- The join step of a 10 000-record spend report drops from about 800 ms to tens of milliseconds, with byte-identical output.
- No dependency and no tooling change: three facilities of the pinned runtime.
- The family gets a rule with its preconditions and its limits written down.

### Negative Outcomes

- **CPU time is not load-independent.** It carries cache and memory contention, shared execution units and lower clock rates: the prototype rose from 32.76 ms to 45.21 ms between load 10.5 and 16.3, and the base from 795 to 868 ms to 0.92 to 1.36 s. The same-verdict property rests on the count and on the margin; it would not hold for a budget with a margin of two.
- **The metric is process-wide in Bun.** A worker thread's, garbage collection's and runtime threads' CPU during a sample is attributed to it.
- **The metric is per process.** A child process's CPU is not counted, so the rule does not reach work that spawns.
- **Elapsed time is not gated.** A latency regression that adds no CPU — a host change, a scheduling change — is invisible to the gate and visible only in the printed reference.
- **Alone, the CPU-time assertion is weaker than an elapsed-time assertion at the same figure**, because one thread cannot spend more CPU than elapsed time; the count is what makes the gate stronger than before.
- **The count sees one dimension.** It counts numeric-index reads of the event list. A regression super-linear in the records alone, or in another input, passes it and falls to the CPU-time assertion and to review.
- **Twenty samples make a coarse p95.** The nearest rank at index 18 tolerates exactly one slow sample in twenty.
- **The timeout is itself a margin.** A hang now costs up to 60 s, and a product whose cost sits near the budget would spend most of the timeout collecting twenty samples under load.
- **The instrument costs CPU.** The Proxy adds about half the linear join's CPU (45.21 to 67.11 ms); a timed fold that carries the Proxy measures the product plus the instrument unless the test says otherwise.
- **No idle-host run exists.** This host's load never fell below 7 during the readiness round, the ticket's load of 2026-12-17 was not reproduced, and sibling-process load stands in for it.
- **The delivered test does not exist yet.** Its loaded-host verdict is unproven until PH-02 records a run.
- **The other timing budgets stay as they are.** TC-PROJ-037 and TC-PARITY-003 remain elapsed-time or timeout gated and load-sensitive, so the aggregate can still go red on a busy host for their account.
- **Two suites declare the id `TC-SPEND-011`.** A reader following the id from this record may land on `tests/behaviour/spend-phase-fallback.test.ts` (readiness RFIND-08).

### Unresolved Questions

- [ ] Is the bound fold one of the twenty timed samples or a fold of its own, and does the gated CPU figure include the Proxy? (owner: the GH-591 contract, PH-02; recommended default: time the uninstrumented call and say so in the header)
- [ ] What does the delivered test measure under sibling gate-battery load, and at what load? (owner: GH-591 PH-02 — one recorded loaded-host run in pm-notes and the reference load named in the test header; readiness RFIND-02)
- [ ] What is the idle-host figure for the delivered test? (owner: the first quiet-host run after merge, recorded as step or retrospective evidence)
- [ ] Does the family convert, budget by budget, and with what margin: TC-PROJ-037 over real checkouts and TC-PARITY-003 over sixty composed runs — is each a pure in-process fold, and does either spawn? (owner: the GH-575 family change, citing this record)
- [ ] Do the pages keep naming elapsed-time figures now that CI gates CPU time, or state both and name which is gated? (owner: GH-591 PH-03; contract DEC-03 pins the wording; recommended default: state both)
- [ ] Should the gate-battery concurrency limit (GH-582) bound the documented load, so that the reference load in the test header is a bound the product guarantees rather than one the host happened to show? (owner: GH-582)
- [ ] Should a decision-record test pin this record and its index row, as TDR-0091 and TDR-0095 have? (owner: the GH-591 pull-request review; recommended default: no pin in this change unless the contract declares the test path)

## Implementation Plan

This record is GH-591's system decision, so its implementation is that change's own delivery (contract revision 2, PH-01 to PH-04), and the record is landed before the code it governs.

1. **This step: the record and its index row.** This record at the next free TDR id, with one row and one paragraph in `00-index.md`. The PM lands both through the commit primitive once the revised contract declares both paths; an untracked file is staged only inside a declared scope, so an undeclared record is left behind by the commit. **Exit:** the record and its row are on the branch.
2. **The contract revision.** DEC-01 and DEC-05 cite TDR-0096 D-1, D-2 and D-4; RFIND-01's per-fold count and RFIND-03's premise are carried into AC-01, AC-03 and PH-02; the D-1 measurement rule — the gated CPU figure is the product's call, or the header says otherwise — is settled in PH-02; and one loaded-host run is added to PH-02 (RFIND-02). **Exit:** readiness finds the decisions cited and the two findings applied.
3. **The linear join (PH-01).** One event-by-runId index, the semantic-equivalence case written and green on the base before the index edit, and the existing spend-join suites green after it (readiness RFIND-04). **Exit:** the count reads 20 000 per fold and the output is byte-identical.
4. **The gate (PH-02).** TC-SPEND-011 rewritten to D-4's numbers, base-red on the count, with the loaded-host run recorded. **Exit:** the suite is red on the base join and green on the linear join, on an idle and on a loaded host.
5. **The pages (PH-03).** The three performance-budget pages state the indexed linear join, the method and the retained budget, with their front matter reconciled (readiness RFIND-06). **Exit:** no page contradicts the record.
6. **The pin and the release (PH-04).** The doc-conformance case pins the page statements, and the five-package changeset bounds the release. **Exit:** the aggregate gate exits 0.

**Rollout guardrails.** The record precedes the code, so no measurement lands without its authority. The instrument stays on the test side and the join's output stays byte-identical. No other timing budget, workflow or battery setting is touched. A page is reconciled only with the pin that asserts it.

## Communication Plan

Audience: developers and lanes running `pnpm check` in this repository, and the authors of the other timing budgets and of GH-582 (`governance.informed`). Message: TC-SPEND-011 now gates a deterministic event-list read count and CPU-time p95 ≤ 2 000 ms at 10 000 records, prints wall-clock p95 as a reference, and gives the same verdict on an idle and on a loaded host; a red is a product regression. Channel: the GH-591 pull request, the three performance-budget pages and this record. Timing: at rollout; the family change reads this record before it converts any budget.

## Verification Criteria

- **Metric: the same verdict on an idle and on a loaded host.** Measurement point: TC-SPEND-011 in the lane's worktree. Method: the suite run on a quiet host and once while sibling gate batteries run, each at a recorded load average. Target: the same verdict on both, with 20 000 reads per fold and CPU-time p95 at least an order of magnitude under 2 000 ms on both. Window: PH-02 for the loaded half; the first quiet-host run after merge for the idle half. Owner: GH-591; the owner for the quiet-host run.
- **Metric: a super-linear regression fails fast.** Measurement point: the suite against the base quadratic join. Method: the count assertion. Target: red at read 160 001, after 16 complete records, in milliseconds. Window: PH-02's base-red proof (contract PROOF-01). Owner: GH-591.
- **Metric: the budget is asserted unchanged.** Measurement point: the test and the three pages. Method: code review of the asserted figure and the doc-conformance case. Target: 2 000 ms asserted on every run; 500 ms at 1 000 records still documented. Window: PH-03 and PH-04. Owner: `@reviewer`.
- **Metric: sample collection survives a loaded host.** Measurement point: the loaded-host run. Method: the run's outcome. Target: a verdict, never a timeout, with the 60 000 ms timeout declared. Window: PH-02. Owner: GH-591.
- **Metric: the join's cost.** Measurement point: the CPU-time p95 printed by the suite. Method: the printed figure on both hosts. Target: at least an order of magnitude under the budget (the prototype measured 13.33 ms on a quiet host and 32.76 to 45.21 ms under load). Window: PH-02 and the first quiet-host run. Owner: GH-591.
- **Metric: exact semantics.** Measurement point: the spend-join behaviour, determinism, privacy and bounds suites and the semantic-equivalence case. Method: the suites on the base before the index edit and on the branch after it. Target: green on both, byte-identical output. Window: PH-01. Owner: `@reviewer`.
- **Metric: the boundaries hold.** Measurement point: the branch's changed paths. Method: `git diff --name-only` against the base. Target: no path for TC-PROJ-037, TC-PARITY-003, `scripts/gate/**` or the CI workflows. Window: the pull-request review. Owner: `@reviewer`.
- **Metric: the record, the index and the contract agree.** Measurement point: this record, `00-index.md` and the contract. Method: reading. Target: one index row and one paragraph; DEC-01 and DEC-05 cite TDR-0096; this record's numbers equal the contract's. Window: the pull-request review. Owner: `@reviewer`.

## Confidence Rating

**Medium-high.** The defect is established by four changes' own records and reproduced by execution: the delivered gate's verdict moves with the host and not with the code. The two halves of the method are established by execution on the pinned runtime: the count discriminates at a fixed read, and CPU time equals elapsed time for an uncontended single thread while excluding a child's time and including a worker's. The product fix is established on 600 seeded fixtures. What is not claimed is any measurement of the delivered test: its loaded-host verdict and every idle-host figure are `TO-CONFIRM` with owners, and the readiness round's prototype figures are the prototype's, not the delivery's. The rule's central limit is stated, not hidden: CPU time is load-robust and not load-independent, so the same-verdict property rests on the count and on the margin the fix creates. AI-generated confidence is not evidence; the pm-notes, the executed reproduction and the two probes are.

## References

- [GH-591 contract](../changes/2026-12/2026-12-19--GH-591--spend-join-p95-load-robust/chg-GH-591-contract.yaml) at revision 2: DEC-01, DEC-02, DEC-05, NG-01 to NG-05, OQ-01, AC-01 to AC-04, API-1 to API-4, VFACT-01 to VFACT-10, PROOF-01 to PROOF-04, PH-01 to PH-04.
- [GH-591 readiness round 1](../changes/2026-12/2026-12-19--GH-591--spend-join-p95-load-robust/readiness-review/readiness-iter-1.md): RFIND-01 to RFIND-09, the loaded-host reproduction (`:33`) and the five scratch measurements (`:36-41`).
- GH-591 pm-notes: the intake of 2026-12-19 and the remediation receipt that routes RFIND-07 to this record.
- The four gate runs whose notes carry the trigger: [GH-470](../changes/2026-12/2026-12-15--GH-470--delivery-plan-amendments/chg-GH-470-pm-notes.yaml) `:37`; [GH-545](../changes/2026-12/2026-12-16--GH-545--queue-park-recovery-fence/chg-GH-545-pm-notes.yaml) `:73`; [GH-571](../changes/2026-12/2026-12-16--GH-571--fresh-lane-provisioning-build-bound/chg-GH-571-pm-notes.yaml) `:82,94`; [GH-576](../changes/2026-12/2026-12-16--GH-576--sync-resolve-front-matter-conflict/chg-GH-576-pm-notes.yaml) `:46,100,103`.
- `tests/checks/spend-join-performance.test.ts:7-18` and `packages/core/src/domain/spend-join.ts:146-157`: the delivered gate and the delivered join.
- [feature-spend.md](../spec/features/feature-spend.md) `:307`, [feature-cost-join.md](../spec/features/feature-cost-join.md) `:177,185` and [nonfunctional.md](../spec/nonfunctional.md) `:169-188`: the budget statements and the NFR-TOOL-003 rows cited in Context.
- The precedent suites: `tests/behaviour/metrics-read-cost.test.ts`, `tests/behaviour/action-read-cost.test.ts`, `tests/behaviour/spend-performance.test.ts`, `tests/checks/privacy-performance.test.ts`, `tests/behaviour/projects-performance.test.ts` and `tests/conformance/dispatch/dispatch-parity-battery.test.ts`.
- This author's probes (2026-12-19, `bun -e`, run in the GH-591 worktree at a load average of 4.7 on 16 CPUs, Bun 1.4.4, no file written). *Probe 1:* a single-threaded loop of 8 000 000 iterations measured 62.2 ms by `process.cpuUsage()` against 62.0 ms by `Date.now()` and 62.2 ms by `performance.now()`. *Probe 2:* a child that spun 300 ms left the parent's `process.cpuUsage()` 1.0 ms higher over a 305 ms wait.
- [TDR-0081](TDR-0081-gate-battery-duration-and-affected-selection.md): the gate battery, its report-only duration target (D4) and the verdict rule this record does not touch (C-4, C-5).
- [TDR-0094](TDR-0094-gate-outcome-reuse-and-ci-run-dedupe.md): the CI concurrency group the aggregate runs under (C-6).
- GH-575 and GH-582, as the PM's brief and the contract name them: the timing-budget family and the gate-battery concurrency limit. Neither is verified from this checkout.
