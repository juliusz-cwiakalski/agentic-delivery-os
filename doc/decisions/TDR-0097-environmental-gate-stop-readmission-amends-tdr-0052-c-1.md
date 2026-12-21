---
id: TDR-0097
decision_type: tdr
status: Proposed
created: 2026-12-20
decision_date: null
last_updated: 2026-12-20
ados_distribution: internal
summary: "GH-596 DEC-03 and AC-02: TDR-0052 C-1 and DC-2 are amended by scoped supersession so that a clean session exit stays terminal with one bounded exception. When the observed run end's truth read carries a failed recorded gate outcome at the gates state, recorded after this iteration's gate-stop reference instant, which every iteration captures from the injected clock before its harness call, spawn or resume, that classifies environmental, and the lane's readmissionCount is below two, the invocation does not end: it appends one active stop record carrying the typed stop cause, park reason and eligible-at condition, resumes the recorded session only once the eligible-at condition holds (host load below the declared threshold, or the declared cool-down elapsed), and counts the re-admission only in readmissionCount on that record. A re-admission is a continuation and not a restart: it consumes no restart ordinal, appends no economics.restart, neither consumes nor is refused by lane.restart-budget, and leaves the envelope's restarts unchanged, because TDR-0052 defines a restart by its cause (a corroborated stall or a harness-reported timeout), its record (economics.restart with reason watchdog.liveness-stalled) and its bound (lane.restart-budget), and widening that closed vocabulary is what its own revisit trigger forbids doing locally. At most two re-admissions; a further environmental stop publishes exactly one typed blocker question and performs no third resume. A non-environmental gate stop records its cause and park reason with no eligible-at condition and stays terminal as delivered. TDR-0052 C-8 and DC-8 keep their rule and read their one admitted iteration under the exception; every other clause of TDR-0052 stands, TDR-0088's amendment of DC-4 is untouched, and TDR-0049 DC-2 gains the one active stop append. Neither record is edited and both stay Proposed."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os dispatch engine: the in-process loop's terminal rule for a clean session exit at the gates state, and the accounting of an environmental gate stop's re-admission"
decision_scope: repo
review_date: null
business_impact: "A lane stopped at the gates state by a gate battery that failed under host load is resumed by the engine when the host is quiet, at most twice, instead of waiting for a prompt. The ticket records 9 stops that waited 26.2 lane-hours in the 24-hour window of 2026-12-17, 6 of them at the gates state after such a battery (24.3 h), and 7 stops that waited 73.0 lane-hours in its 2026-12-19 retrospective, three of them (26.5 h) for a quiet host; those figures are the owner's and are not reproducible from the repository. The cost is bounded and declared: each re-admission re-pays the recorded session's prefill context, at most two per lane, and the third environmental stop publishes one blocker question instead. The restart budget, the economics ledger and the supervisor's accounting are untouched, so no operator's stall budget moves."
customer_impact: "An operator no longer resumes, by prompt, a lane that stopped because the host was loaded: the lane carries its typed stop cause, park reason and eligible-at condition on an active stop record and in `dispatch status`, waits without a session while the condition does not hold, and is resumed at most twice. The condition is the ticket's OR: a quiet host, or the declared cool-down elapsed, so under sustained load the second arm resumes without the host having changed and the bound is spent after two cool-downs. After the second re-admission a further environmental stop raises one typed blocker question and the lane ends with its delivered classification, so a person is asked only when two attempts have also failed. A stop whose cause is not environmental behaves exactly as today. The envelope's `restarts` and `lane.restart-budget` keep their meaning; a re-admission is read from `readmissionCount`."
classification:
  domains: [dispatch, harness, state, delivery-lifecycle, operations, gate-integrity]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: medium
  urgency: high
  uncertainty: medium
  blast_radius: team
  recurrence: recurring
governance:
  driver: "@decision-advisor (GH-596 Definition of Ready round 1, RFIND-01: the readiness reviewer routes the precedent-setting exception to a system record and the PM delegates it; this record)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-596 pull-request review; AI does not accept this R2 record. Ticket AC-02 is the owner's mandate for the exception's direction and needs no further input to be authored; the record's own acceptance is that review"
  contributors:
    - "@readiness-reviewer (Definition of Ready round 1, 2026-12-20: RFIND-01, material, which locates contract DEC-03 against TDR-0052 C-1 and DC-2, the current-truth restatements, the code comment and TC-LOOP-004, and the reproduction that counted the recorded gate outcomes; RFIND-03 to RFIND-09, useful, which name the signal, the vocabulary, the runtime semantics and the observables this record leaves to the contract; round 2, 2026-12-20: RFIND-10, material, which found this record's reference instant undefined on a fresh-spawn iteration, and RFIND-11, cosmetic)"
    - "@contract-author (contract revision 2: DEC-01 to DEC-06, AC-01 to AC-06, OQ-01 to OQ-03, the reconciliation target this record settles)"
    - "@pm (the decision routing of RFIND-01 as a system decision, and the delegation)"
    - "@decision-advisor (repository analysis over TDR-0052, TDR-0049, TDR-0088, the current-truth pages and suites, the loop's code and the recorded gate outcomes; this record and its rework)"
    - "@decision-critic (the independent challenge of 2026-12-20 under D10: REWORK on the first draft, five major findings CR-1 to CR-5 and four minor or note findings CR-6 to CR-9, with a declared independence caveat; every finding is accepted and answered by this revision under Adversarial challenge)"
  reviewers:
    - "@reviewer"
    - "@decision-critic (its REWORK on the first draft is answered by this revision; no second critic pass is commissioned, and the owner's review is the decision)"
    - "Human owner (GH-596 pull-request review: this record moves Negotiable: no constraints of two delivered records)"
  performers:
    - "@coder (GH-596 PH-02: the run path's stop, wait, re-admission and blocker seam, the active stop record, and the accounting on the lane record)"
    - "@doc-syncer (GH-596 PH-03: the scoped qualifier on the current-truth pages and the code comment, citing this record)"
    - "@contract-author (the contract revision that cites this record as a DEC-, adds the proof obligations D-6 names, and adds the two pages to goal.docs and AC-06)"
    - "@pm (landing this record and its index row through the commit primitive once the contract declares both paths)"
  informed:
    - "Operators reading `restarts` on the dispatch envelope and the lane record: a re-admission appears as readmissionCount and never as a restart, and a lane waiting on its eligible-at condition reads `active` with a `gateStop` status fact"
    - "The supervisor and daemon restart producers and cross-invocation restart admission: unchanged, because no re-admission appends economics.restart"
    - "Authors of the gate-battery concurrency limit (GH-582) and of pause by command (GH-557): the boundaries the ticket keeps apart"
    - "Readers of TDR-0052, TDR-0049 and TDR-0088: all three stay Proposed, unedited, and in force outside the clauses named here"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, critic, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers:
    - "@decision-critic (2026-12-20, commissioned under D10 on this record's first draft): REWORK, findings CR-1 to CR-9; the verdict was accepted, not overridden, and this revision answers every finding in the record's Adversarial challenge section; its independence caveat is the guide's, a critic of one model family is a first-pass check and not independent assurance"
revisit_triggers:
  - "A third re-admission, or a bound other than two, is proposed: D-1's bound is reopened with the two rates the Verification Criteria name, re-admissions that end green and blockers published at the bound."
  - "A reset of readmissionCount is proposed, for example when a lane progresses past the gates state and re-enters it after review_fix: the bound of C-1 is reopened as an amendment of this record, never settled as a contract choice."
  - "A load-induced outcome recorded as aggregate-check-failed is shown to be environmental and must be re-admitted: the classification signal is reopened with recorded evidence, and this record's C-1 is re-read against it (contract DEC-02)."
  - "A re-admission is proposed to consume a restart ordinal or to append economics.restart: the closed restart-reason vocabulary and the supervisor's producer rules are reopened, never widened locally, as TDR-0052's own revisit trigger requires."
  - "Any other clean exit is proposed to be re-admission-eligible: a premature end a harness believes retryable, a refused session, or a stop at any state other than gates. The terminal rule is reopened with an incident, as TDR-0052 line 52 requires; this record's exception does not generalize by analogy."
  - "The eligible-at condition is proposed as an AND, or the cool-down arm is proposed to require a quieter host than the stop observed: the condition is reopened with the rate of re-admissions whose re-admitted run fails for the same load."
  - "The owner's retrospective proposal lands, typed causes for answered-condition and battery-slot waits with a slot wait not spending the two: this record's count is re-read against that change (contract OQ-01)."
  - "TDR-0052 or TDR-0049 is accepted, superseded, or renumbered. The clause dispositions of D-4 are re-read against that record's text as accepted, since this record's quotations were taken from both as they stand Proposed."
  - "TDR-0088's dispositions of TDR-0052 are re-authored, or TDR-0049 DC-2's write points are moved by another record: D-4's rows are re-read so that each amendment names its clauses."
  - "A sibling lane lands a record under this number. The record that lands second is renumbered at that merge, and every citation named here follows it."
  - "The gate-battery concurrency limit (GH-582) lands, or more gates become load-robust (TDR-0096): the threshold and cool-down defaults are re-read with the observed host load, since fewer load-induced outcomes mean fewer environmental stops."
links:
  # TDR-0096 was the last TDR in doc/decisions/ and in doc/decisions/00-index.md
  # when this record was authored on 2026-12-20, so the next free TDR number is
  # TDR-0097. A sibling lane that lands its own TDR-0097 first renumbers the
  # record that lands second, as the index records for earlier renumberings.
  related_changes: ["GH-596", "GH-347", "GH-426", "GH-413", "GH-582", "GH-557"]
  supersedes: ["TDR-0052", "TDR-0049"]
  superseded_by: []
  spec:
    - "doc/spec/features/feature-dispatch-engine.md"
    - "doc/spec/features/feature-session-lifecycle-economics.md"
    - "doc/spec/features/feature-verify-gates.md"
    - "doc/quality/test-specs/test-spec-dispatch-engine.md"
    - "doc/guides/change-lifecycle.md"
    - "doc/changes/2026-12/2026-12-20--GH-596--environmental-gate-stop-readmission/chg-GH-596-contract.yaml"
    - "doc/changes/2026-12/2026-12-20--GH-596--environmental-gate-stop-readmission/readiness-review/readiness-iter-1.md"
  contracts:
    - "packages/core/src/app/dispatch.ts"
    - "packages/core/src/contracts/dispatch.ts"
    - "packages/core/src/contracts/economics.ts"
    - "packages/cli/src/commands/verify-gates.ts"
    - "tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts"
    - "tests/behaviour/dispatch-restart-budget.test.ts"
    - "tests/behaviour/dispatch-token-closure.test.ts"
  diagrams: []
  decisions: ["TDR-0052", "TDR-0088", "TDR-0049", "TDR-0053", "TDR-0005", "TDR-0094", "TDR-0096", "ODR-0004", "ODR-0007"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# TDR-0097: A Clean Session Exit Stays Terminal Except for a Recorded Environmental Gate Stop, Which the Engine Re-Admits at Most Twice When the Eligible-At Condition Holds, Counted on the Lane Record and Never as a Restart (TDR-0052 C-1 and DC-2 Amended)

> **Traceability.** Change GH-596 (milestone M6: Efficient change delivery). Its contract revision 2 states the stop fields in **DEC-01**, the eligibility, the two-re-admission bound and the blocker in **DEC-03**, the owner's mandate in **AC-02**, the typed cause and its count in **AC-03**, and the unchanged paths in **AC-04** and **NG-06**; its Definition of Ready round 1 raises **RFIND-01** (material), which locates DEC-03 against TDR-0052 C-1 and DC-2 and the current-truth restatements and routes the record, and its round 2 raises **RFIND-10** (material), which finds D-1's reference instant undefined on a fresh-spawn iteration and is corrected in this revision. An independent `@decision-critic` pass challenged the first draft under D10 and returned REWORK; its verdict and the findings this revision answers are recorded under **Adversarial challenge** in the Decision section. Amends **TDR-0052 C-1 and DC-2, with their restatements named in D-2 and D-4, and TDR-0049 DC-2's write points, named in D-3, by scoped supersession** (ODR-0004 DC-5; ODR-0007 §Scoped Supersession); every other clause of both records stands unamended here, and TDR-0088's amendment of TDR-0052 DC-4 is untouched.

## Context

Records, code and pages were read on 2026-12-20.

- **FACT:** Two clauses make a clean exit unconditionally terminal, and both are `Negotiable: no`. [TDR-0052](TDR-0052-in-process-bounded-restart-loop.md) C-1 states "A session that exits cleanly ends the invocation with its derived result, regardless of the harness-reported outcome and regardless of whether the bound has room. No path restarts a clean exit." (lines 116-121); DC-2 states "The loop never restarts a clean session exit, regardless of the harness-reported outcome or the bound." (line 302). Its driver 2 gives the reason: "Never re-prompt a session that decided to stop. A clean exit is a conclusion; restarting it repeats the same context and the same conclusion at full token cost." (line 177).
- **FACT:** TDR-0052 anticipated one reopening and named its price. Its revisit trigger reads: "A clean exit is proposed to be restart-eligible (for example because a harness reports a premature end it believes is retryable): the terminal rule is reopened with an incident, because re-prompting a session that decided to stop repeats the same conclusion and burns tokens." (line 52). A second trigger reads: "A second restart reason is wanted (a resume-economics or provider-park restart): the delivered closed reason vocabulary and the supervisor's producer rules are reopened, never widened locally." (line 54).
- **FACT:** TDR-0052 defines a restart three times over, and the definition is what this record must not blur. By **cause**, C-2 and DC-3: only a corroborated liveness stall or a harness-reported timeout is restart-eligible, and "a failed, premature-end, refused, or completed session is not restart-eligible on that basis". By **record**, C-4: "Each restart consumes exactly one ordinal and appends exactly one delivered `economics.restart` record with the delivered reason `watchdog.liveness-stalled` — a stall is the loop's only restart cause ... No new record kind and no new reason is introduced." (lines 137-142). By **bound**, C-5 and DC-6: `lane.restart-budget`, default 3. DC-7 draws the line this record uses: "Operator resume is not a restart ... only an automatic post-stall restart does [consume an ordinal]." (line 307). And C-8 and DC-8 state what an admission at or above that bound does: "the dispatch runs one iteration, and only a stall in that iteration produces `max-restarts`", and "A clean exit in that iteration keeps its own classification" (lines 167, 308).
- **FACT:** The restart-reason vocabulary is closed at two values, `watchdog.liveness-stalled` and `session-interrupted`, and the second is a supervisor and daemon reason (`packages/core/src/contracts/economics.ts:48-51`; TDR-0052 lines 95, 139).
- **FACT:** TDR-0088 already amends TDR-0052, and left C-1 and DC-2 standing. [TDR-0088](TDR-0088-stall-ladder-resumed-iteration-amends-tdr-0051-tdr-0052.md) amends TDR-0051 DC-4 and TDR-0052 DC-4 by scoped supersession for resumed iterations and records C-1 and DC-2 as "Retained; its instant narrowed by the specification's F-1 and not amended here" (D6 rows for C-1 and DC-2; D7, first bullet): on a resumed iteration a clean client exit no longer ends the invocation, because the derived result is produced at the resumed run's published end. It narrowed *when* a clean exit is classified; it made no clean exit eligible to continue. It names TDR-0049 DC-2 and, by its PM ruling R6, does not amend it.
- **FACT:** On base only a resumed iteration captures a reference instant, and that instant is the ladder's. The run path takes one from the injected clock immediately before the harness call when a handle already exists, observation is active and a cadence seam is composed, and its comment states "A fresh spawn is not a resume and captures none" (`packages/core/src/app/dispatch.ts:1721`, `:1724-1731`); the bounded start wait runs only when it is defined (`:1877`), the page states the capture for "a resume iteration" (`doc/spec/features/feature-dispatch-engine.md:128`), and TDR-0088 C-5 keeps a fresh-spawn iteration unchanged, `Negotiable: no` (lines 170-175). An ordinarily started invocation's first gate stop therefore falls on the fresh-spawn iteration, where no instant exists to bind a recorded outcome to the run, and the recorded-outcome read takes no time bound today (`packages/cli/src/production.ts:4559`). (Read 2026-12-20 after Definition of Ready round 2, RFIND-10.)
- **FACT:** The current truth restates the rule in eight places. The dispatch-engine page, step 10: "A stall that is still current when collection resolves, or a harness-reported timeout, is restart-eligible; a clean session exit is always terminal." (`doc/spec/features/feature-dispatch-engine.md:133`); and its admitted-iteration sentence: "An admitted iteration at or above a persisted count still runs once; only a stall in it produces `max-restarts`, and a clean exit keeps its own classification." (`:166`). The economics page: "A clean session exit is always terminal: it is never restarted and never re-keyed to `max-restarts` by an already-reached bound." (`doc/spec/features/feature-session-lifecycle-economics.md:195`). The dispatcher test-spec, lines 379-380: "given a clean session exit / then it is terminal: nothing is terminated and nothing is restarted, even at or above the persisted bound" (`doc/quality/test-specs/test-spec-dispatch-engine.md`). The loop's own comment: "a clean session exit is ALWAYS terminal, and only a corroborated liveness stall or a harness-reported timeout is restart-eligible" (`packages/core/src/app/dispatch.ts:1682-1685`). The parity suite's title, TC-LOOP-004 "a clean exit is always terminal", whose matrix runs four harness outcomes at two persisted counts and asserts one iteration, no restart and no terminate (`tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts:762`). The restart-budget suite's header and its case "a clean exit at persisted count ... keeps its classification" (`tests/behaviour/dispatch-restart-budget.test.ts:9`, `:38`). The token-closure suite's comment "every CLEAN session exit at the bound keeps its own classification" (`tests/behaviour/dispatch-token-closure.test.ts:68`).
- **FACT:** A resume of a recorded session is not by itself an ordinal-consuming act. Step 6: the operator resume "consumes no restart ordinal" (`feature-dispatch-engine.md:129`). Step 9: a preserved peak-park episode "resumes the preserved session on the same branch and worktree with one `resumed` and no restart ordinal" (`:132`). TDR-0052 C-6 and DC-7 say the same for the operator resume. Ordinal consumption is a property of the restart's cause, not of the resume act.
- **FACT:** The durable lane record carries `iterationOrdinal` and `restartsConsumed` and no stop cause, park reason, eligible-at condition or re-admission count; its states are `active | terminal`, commented "one active record per acquisition, one terminal per classification" (`packages/core/src/contracts/dispatch.ts:738-739`, `:764-765`). [TDR-0049](TDR-0049-dispatch-owned-durable-lane-record.md) DC-2 lists its write points: "Exactly one `active` append when a fresh spawn or a resume yields a session handle, before any evidence is collected; exactly one `terminal` append carrying the final token and outcome when the dispatch reaches its final classification" (line 273). TDR-0049 is `Proposed` with an empty `superseded_by` and has no row in the binding register.
- **FACT:** A gate battery that failed under host load leaves a recorded outcome. The lifecycle recorder records `aggregate-check-timed-out` for a timed-out aggregate run and appends one `gate.outcome` with the gate-set identity, the head SHA and one `{ gateId, verdict, reason }` entry per suite (`packages/cli/src/commands/verify-gates.ts:851-865`, the three reason literals at `:860-863`; `doc/spec/features/feature-verify-gates.md:161-166`). One change's `events.jsonl` interleaves that gate set with `change.lint.v1`, `change.preflight.v1` and `delivery.merge.gates.v1` outcomes, so a read of the latest event can see another gate set's pass after a timed-out battery (readiness Reproduction; RFIND-02). [TDR-0094](TDR-0094-gate-outcome-reuse-and-ci-run-dedupe.md) reuses a recorded outcome only when it is green, so a failed outcome is never a reused one.
- **FACT:** Timed-out quality-gates outcomes cluster on the day the ticket measured. Across `doc/changes/**/events.jsonl`, gate set `delivery.quality-gates.v1*`, 23 gate entries carry `aggregate-check-timed-out`: 15 on 2026-12-17, none on 2026-12-18 (read 2026-12-20; it reproduces the readiness reviewer's Reproduction counts and the critic's recount).
- **ASSUMPTION:** The waits are long, measured, and the owner's. The ticket records that in the 24-hour window of 2026-12-17 nine lane stops waited 26.2 lane-hours for a resume by prompt, six of them at the gates state after a gate battery that failed under host load (24.3 h, the longest 7.95 h and 7.46 h), and its retrospective of 2026-12-19 records seven stops that waited 73.0 lane-hours, three of them (26.5 h) for a quiet host or a free battery slot. The readiness reviewer could not reproduce the lane-hour figures from the repository, and neither does this record; the corpus count above is what the repository corroborates.
- **FACT:** The owner mandated the exception's direction and its fence. Ticket AC-02: "While the eligible-at condition does not hold, the engine does not re-admit the lane; when it holds, the engine re-admits the lane, up to two times; after the second re-admission a further environmental stop publishes a blocker instead of a third re-admission." Its availability NFR: "a lane is re-admitted at most two times per environmental stop; the count is recorded on the lane." Its "Not to do", in full: "no change to the peak-window park and resume path, lease rules, gate battery content or verdicts; no third re-admission for an environmental stop; no change to when a blocker is published for a non-environmental cause." The NFR's "per environmental stop" is read here with AC-02 and the contract's DEC-03, "at most two re-admissions in total across repeated environmental stops": two in total across a lane's consecutive environmental stops, the third stop publishing the blocker. The reading in which the count restarts at each stop is rejected, because it would leave a lane's lifetime unbounded and contradict AC-02's "after the second re-admission".
- **FACT:** The contract resumes a cleanly exited session and is silent on the accounting. Contract revision 2 DEC-03 has the run path, "when a completed session's truth read carries a failed gateStop at the gates state", record the stop fields, wait while ineligible, then "resumes the recorded session and increments readmissionCount (1 then 2)"; it names no `economics.restart`, no restart ordinal and no `restart-budget`, and it does not bind the outcome to the run that just ended. DEC-01 places the fields on the existing `dispatch.lane` record without naming its state. No proof of revision 2 asserts the accounting, and no command of its `work` runs the parity stall-loop, restart-budget or token-closure suites. The contract cites no TDR-0052, declares no decision record, and its `goal.docs` and AC-06 omit the economics page and the dispatcher test-spec page (RFIND-01).
- **FACT:** The record form is settled. A successor that moves identified clauses of a predecessor "supersedes **only** the clauses that move, leaves every other clause in force, records the partial supersession in `links.supersedes` and the decision register, and does **not** set `superseded_by` on" the predecessor, "whose statuses stay `Proposed` and whose files are not edited" ([ODR-0007](ODR-0007-mechanical-rename-product-vocabulary.md) §Scoped Supersession, line 496, following [ODR-0004](ODR-0004-flat-record-set-rename-projects-to-repos.md) DC-5, lines 203-205); TDR-0082, TDR-0087, TDR-0088, TDR-0092, TDR-0093 and TDR-0095 apply it. TDR-0052 and TDR-0049 are `Proposed` with empty `superseded_by` (lines 58-59; 59-60) and neither has a row in the binding register (`doc/decisions/00-register.md` names neither), so the register owes no row and the partial supersession is recorded in `links.supersedes` alone, as TDR-0088 records for TDR-0052.
- **FACT:** The lifecycle guide requires the record. "Major decisions: If the contract surfaces a hard-to-reverse, precedent-setting, or cross-component decision, delegate to `@decision-advisor` to produce a decision record ... before proceeding, and record it as a `DEC-` in the contract." (`doc/guides/change-lifecycle.md:256`).
- **Why now:** RFIND-01 fails three readiness facets and blocks the change. DEC-03 as written contradicts a `Negotiable: no` constraint of a delivered record and the current-truth restatements, and the contract owes a cited record, the accounting statement and the proof obligations before the gate re-runs.

## Problem Framing (Clarified)

**The decision question.** Under what condition may one dispatch invocation continue after a session's clean exit, and how is that continuation recorded and counted so that TDR-0052's restart accounting keeps one meaning?

**What TDR-0052 left implicit.** C-1 was written for a conclusion the session itself reached, read from a harness outcome and a derived result, and its rationale holds when the conclusion is a function of the session's context: the same context, resumed, reaches the same conclusion. A gate stop under host load is a conclusion about the host. The session's context is unchanged; the condition that produced its conclusion can be. TDR-0052's own revisit trigger (line 52) anticipated exactly one reopening, "with an incident", and the measured waits are that incident. The trigger's price is that the exception must not become a general licence to re-prompt a stopped session, and that the evidence of the cause must belong to the run that stopped.

**Root cause versus symptom.** The symptom is a lane stopped at the gates state that waits hours for a prompt. The cause is twofold: a stop carries no typed cause, so the engine cannot tell a stop that a later instant can cure from a blocker that needs a person; and the loop's terminal rule has no slot for the first kind, so every clean exit ends the invocation.

Three sub-questions follow:

1. **Terminality.** Which clean exits may continue the invocation, on what recorded evidence, under what declared condition, and how often?
2. **Accounting and records.** Is that continuation a restart, with an ordinal, an `economics.restart` and the `lane.restart-budget` bound, or its own count with its own bound; and which record carries the stop while the invocation waits?
3. **Scope of the amendment.** Which clauses of TDR-0052 and TDR-0049 move, which stand verbatim, and what becomes of the current-truth restatements?

**What this record does not decide.** It does not decide the classification signal and its reach (contract DEC-02; RFIND-03), the park-reason vocabulary (DEC-01; RFIND-04), the prompt the re-admitted session receives and the cadence of the wait (DEC-03; RFIND-05), the host-load reader's unit and the two defaults (DEC-04; OQ-02, OQ-03; RFIND-06), the blocker-timing observable (RFIND-07), or the retrospective's proposed answered-condition and battery-slot causes (OQ-01; RFIND-09). Each is the change's own decision, recorded in its contract. This record decides the exception, its bound, its accounting, the stop record's state and the lease rule of the wait, and the clauses it moves.

Deliberately out of scope: the stall ladder and TDR-0088's resumed-iteration admission; the eleven delivery-result tokens, their projections and exits; the attempt record's shape; the artifact-first derivation ladder; the peak-window park and resume path and the queue park cause vocabulary; the lease admission and renewal rules; the gate battery's content and verdicts; the supervisor's and daemon's restart producers; the shell fallback's own resume path.

## Constraints (Hard Requirements)

### C-1: The exception is typed, bound to the run that stopped, conditioned and bounded

- **Statement:** A clean session exit is re-admission-eligible only when the observed run end's truth read carries a failed recorded gate outcome at the `gates` state, recorded after this iteration's gate-stop reference instant, that classifies environmental, and the lane's recorded `readmissionCount` is below two. The invocation then resumes the recorded session only once the eligible-at condition holds (host load below the declared threshold, or the declared cool-down elapsed), at most two times in total; a further environmental stop publishes exactly one typed blocker question and performs no third resume. The check reads only the declared threshold, the declared cool-down, the host load and the clock, never a gate battery. No other clean exit is re-admission-eligible, and an exit with no failed outcome recorded after its own gate-stop reference instant is not an environmental gate stop. A composition that supplies no instant selects no recorded outcome.
- **Source:** AC (ticket AC-01, AC-02, the NFR as read with AC-02, "Not to do"; contract DEC-03) + prior decision (TDR-0052 line 52, the incident-bounded reopening)
- **Verification:** test (PROOF-01 and PROOF-03 over an injected host-load reader and clock: zero resumes while ineligible, one resume per eligibility, `readmissionCount` 1 then 2, exactly one `blocker.question` and no third resume at the bound; owed by the contract revision: the stale-outcome negative, a re-admitted run that records no failed outcome after its gate-stop reference instant is not re-admitted; the first-stop binding, a fresh-spawn iteration's gate stop selects only an outcome recorded after its own gate-stop reference instant, and none when no instant is supplied; and the fresh-spawn ladder path unchanged) + code review
- **Negotiable:** no

### C-2: A non-environmental clean exit stays terminal exactly as delivered

- **Statement:** A clean exit whose stop is not classified environmental records no eligible-at condition, is never re-admitted by this path, and ends the invocation with its delivered classification. TC-LOOP-004's four harness outcomes keep their one-iteration, no-restart, no-terminate assertions at every persisted count, and the restart-budget and token-closure cases that restate the same rule keep theirs.
- **Source:** AC (ticket AC-01, AC-04, "Not to do"; contract NG-07) + prior decision (TDR-0052 C-1 and DC-2, retained outside the exception)
- **Verification:** test (the non-environmental arm of PROOF-03; owed by the contract revision: a command that runs the parity stall-loop, restart-budget and token-closure suites, none of which `work.commands` runs at revision 2) + code review. The clause "no change to when a blocker is published for a non-environmental cause" is asserted by no proof at revision 2 (RFIND-07) and rests on code review until the contract names its observable or drops it.
- **Negotiable:** no

### C-3: A re-admission is not a restart

- **Statement:** A re-admission consumes no restart ordinal, appends no `economics.restart`, neither consumes nor is refused by `lane.restart-budget`, and leaves the envelope's `restarts` and the lane record's `restartsConsumed` unchanged. It is counted only by `readmissionCount` on the lane record. The closed restart-reason vocabulary stays two values and the identity of one ordinal to one record is unbroken.
- **Source:** prior decision (TDR-0052 C-4, DC-6, DC-7; its revisit trigger at line 54, never widened locally)
- **Verification:** test (owed by the contract revision as a `requiredForMerge` obligation: zero `economics.restart` records and an unchanged `restartsConsumed` and `restarts` across a re-admission, and set equality of `ECONOMICS_RESTART_REASONS`; no proof of revision 2 asserts it) + code review
- **Negotiable:** no

### C-4: The attempt-record and terminal-record cardinality of the loop is kept

- **Statement:** The invocation appends exactly one attempt record, at its terminal classification. A re-admitted environmental stop is a continued iteration and not a terminal classification, so it appends none, and exactly one terminal lane record is appended at the final classification. The stop is therefore carried by an `active` record.
- **Source:** prior decision (TDR-0052 C-3 and DC-5; TDR-0088 C-3; TDR-0049 DC-2's one terminal append)
- **Verification:** test (owed by the contract revision: attempt-record count per case, one for the invocation that re-admits twice and then ends, one at the blocker publication, none for an intermediate stop; and exactly one `terminal` lane record per invocation) + code review
- **Negotiable:** no

### C-5: The loop's restart rules stand

- **Statement:** TDR-0052 C-2, C-4 and C-5, DC-3 and DC-6, the recorded divergence on an unverified stall, the stall ladder's order and rungs, and TDR-0088's resumed-iteration admission are unchanged: the clauses that define or account a restart do not move. A stall inside a re-admitted iteration is decided by the delivered ladder and consumes an ordinal exactly as in any other iteration, independently of `readmissionCount`, and only a stall ever produces `max-restarts`.
- **Source:** prior decision (TDR-0052; TDR-0088) + AC (ticket "Not to do")
- **Verification:** test (owed by the contract revision: the parity stall-loop, restart-budget, watch and resume suites in a command, and a stall inside a re-admitted iteration consuming one ordinal and appending one `economics.restart`) + code review
- **Negotiable:** no

### C-6: The park path, the lease rules and the gate battery are unchanged

- **Statement:** The peak-window park and resume path, the standing park refusal, the closed six-cause queue park vocabulary, the lease admission and renewal rules, and the gate battery's content, verdicts and recorded reasons are not changed by the exception. The environmental stop is not a queue park, and the wait renews the lease by the run path's delivered rule for an in-invocation wait.
- **Source:** AC (ticket "Not to do"; contract NG-06, NG-08)
- **Verification:** test (PROOF-06 to PROOF-09 and PROOF-15 through the contract's `cmd-peak`, `cmd-parkcauses` and `cmd-resume` commands; `.jaiship/config.yaml` untouched) + code review
- **Negotiable:** no

> **Table stakes:** the eleven delivery-result tokens with their projections and exits (TDR-0005), the artifact-first derivation ladder (TDR-0053), the `economics.restart` and exhaustion records, `lane.restart-budget` at its default, the lease rules (TDR-0050, TDR-0078, TDR-0080), the closed queue park causes, and the shell fallback. Every alternative below keeps them, and none of them eliminates an alternative.

## Decision Drivers

**Operational drivers (ranked):**

1. **Prompt-free recovery of the largest waiting class.** By the ticket's figures the gates-state stop after a battery that failed under host load is the largest single class of lane-hours waited; a rule that recovers it without a driver prompt ranks first.
2. **Amend the least.** The fewer clauses of a delivered record a rule moves, and the fewer of its restatements it rewrites, the better.
3. **Readable accounting.** An invocation's history should be reconstructible from its records by a reader who knows two counters, not by a decoder that knows which counter a path happened to write.

**Technical drivers:**

4. **Least token spend per recovered lane.** The bound is a constraint; among eligible alternatives the one that spends the least prefill context per lane recovered ranks higher.
5. **Offline decidability.** The rule reads an injected host-load reader and clock, and the delivered control suites stay green without a live host.

**Precedent driver:**

6. **Engage the record that owns a rule when the rule moves.** TDR-0052 owns the terminal rule and TDR-0049 the lane record's write points; moved rules are recorded against them, and the records are not edited.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, on the GH-596 request RFIND-01 routes and the PM delegates.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-596 pull-request review; the AI does not accept this record, and `decision_date` stays null until that acceptance. The ticket's AC-02 is the owner's mandate for the exception's direction, which is why no further input is needed to author the record; it is not the record's acceptance.
- **Contributors:** `@readiness-reviewer` (RFIND-01 and the Reproduction), `@contract-author` (contract revision 2), `@pm` (the decision routing), `@decision-critic` (the independent challenge: REWORK, CR-1 to CR-9), `@decision-advisor` (repository analysis, this record, and its rework).
- **Required reviewers:** `@reviewer`; `@decision-critic`, whose REWORK this revision answers; and the human owner, because this record moves a `Negotiable: no` constraint of a delivered record.
- **Performers:** `@coder` (the run-path stop, wait, re-admission and blocker seam, the active stop record, and the lane-record accounting), `@doc-syncer` (the pages, the suites' restatements and the code comment), `@contract-author` (the DEC- that cites this record, the proof obligations of D-6, and the two added pages), `@pm` (landing this record and its index row).
- **Informed:** operators reading `restarts` and the lane record; the supervisor and daemon restart producers; cross-invocation restart admission; the authors of GH-582 and GH-557; readers of TDR-0052, TDR-0049 and TDR-0088.

**Type and rigor note.** TDR. The architecture-level question, that a bounded restart loop exists inside one dispatch invocation, is delivered (TDR-0051, TDR-0052) and is not reopened. This record fixes how that loop's terminal rule behaves on one path, a clean exit at the gates state, and it amends records of the same type, as TDR-0088 does; the ADR/TDR tie-breaker is not reached because the question is not ambiguous. It is R2 because it moves a non-negotiable constraint of a delivered record, its consequences reach five current-truth pages and four suites, and it spends tokens on the owner's host. It is not R3 because every load-bearing fact is read in this repository, the direction is fixed by the ticket's AC-02 and the rule by the contract's DEC-03, the change is reversible by removing the exception, and the cost is bounded at two; TDR-0052 and TDR-0088 set the same course for the same loop. An independent `@decision-critic` pass was commissioned under D10 because the record moves a `Negotiable: no` constraint, and returned REWORK; the verdict was accepted, not overridden, and this revision closes its findings. As the guide says of a single-model setup, that pass is a first-pass check and not independent assurance, and the decider remains the owner at the pull-request review.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| TDR-0052 C-1 and DC-2 make a clean exit terminal without exception, `Negotiable: no`, and the rule's stated reason is that a resumed context repeats its conclusion | FACT | TDR-0052 lines 116-121, 177, 302 (read 2026-12-20) | Nothing would be amended and this record would be a note | High |
| TDR-0052 C-8 and DC-8 say an admission at or above the bound runs one iteration, with a clean exit keeping its classification | FACT | TDR-0052 lines 165-170, 308, 357; `feature-dispatch-engine.md:166` | No restatement beyond C-1 and DC-2 would move | High |
| TDR-0052 defines a restart by cause, record and bound, draws the resume/restart line at the post-stall cause, and forbids widening the reason vocabulary locally | FACT | TDR-0052 C-2, C-4, C-5, DC-3, DC-6, DC-7; lines 54, 137-142, 307 | C-3 would be a preference rather than a consequence, and ALT-2 would be eligible | High |
| The restart-reason vocabulary is two values, and `session-interrupted` belongs to the supervisor and daemon | FACT | `packages/core/src/contracts/economics.ts:48-51`; TDR-0052 line 95 | A third reason could be added without touching another producer | High |
| TDR-0088 amends TDR-0052 DC-4 and TDR-0051 DC-4, records C-1 and DC-2 as retained, and names TDR-0049 DC-2 without amending it | FACT | TDR-0088 D6 and D7; `links.supersedes: ["TDR-0051", "TDR-0052"]` | The amendments could overlap or this record would duplicate one | High |
| On base only a resumed iteration captures a reference instant, the ladder's; a fresh spawn captures none, so an ordinary invocation's first gate stop falls where the trigger's bound was undefined | FACT | `packages/core/src/app/dispatch.ts:1721`, `:1724-1731`, `:1877`; `feature-dispatch-engine.md:128`; TDR-0088 C-5, lines 170-175; `packages/cli/src/production.ts:4559` (read 2026-12-20) | Without a separate capture on every iteration the trigger is unbound on the main path, or TDR-0088 C-5 is broken to bind it | High |
| TDR-0049 DC-2 lists two write points, one `active` per acquisition and one `terminal` per final classification, and the lane states are closed at `active` and `terminal` | FACT | TDR-0049 line 273; `packages/core/src/contracts/dispatch.ts:738-739`, `:764-765` | A stop record could be appended without amending DC-2 | High |
| The current truth restates the unconditional rule in eight places, one of them the C-8 restatement | FACT | `feature-dispatch-engine.md:133`, `:166`; `feature-session-lifecycle-economics.md:195`; `test-spec-dispatch-engine.md:72`, `:379-380`; `dispatch.ts:1682-1685`; `dispatch-parity-stall-loop.test.ts:762`; `dispatch-restart-budget.test.ts:9`, `:38`; `dispatch-token-closure.test.ts:68` | The documentation phase would owe less than D-5 lists | High |
| A resume of a recorded session consumes no ordinal unless it follows a stall | FACT | `feature-dispatch-engine.md:129` (operator resume), `:132` (park resume); TDR-0052 C-6, DC-7 | C-3 would contradict a delivered rule instead of following one | High |
| A preserved peak-park episode is resumed automatically, inside the invocation, with no restart ordinal, and the in-invocation waits renew the lease at the derived renewal cadence | FACT | `feature-dispatch-engine.md:132` (steps 9 and 10) | An automatic non-stall resume would be without precedent, and the wait's lease rule would be a new decision | High |
| A gate battery that timed out leaves a recorded outcome, one events file interleaves four gate sets, and a failed outcome is never a reused one | FACT | `packages/cli/src/commands/verify-gates.ts:851-865` (literals `:860-863`); `feature-verify-gates.md:161-166`; readiness Reproduction; TDR-0094's green-only reuse | C-1's evidence requirement could not be met from a recorded fact, or a stale outcome could be the trigger | High |
| Timed-out quality-gates outcomes clustered on 2026-12-17: 15 of 23, none on 2026-12-18 | FACT | `doc/changes/**/events.jsonl`, gate set `delivery.quality-gates.v1*` (read 2026-12-20; recounted by the critic) | The ticket's window would not be corroborated in the repository | High |
| The lane-hour waits are long and caused by host load at the gates state | ASSUMPTION | Ticket GH-596 body and the owner's retrospective comment of 2026-12-19; not reproducible from the repository | The urgency falls and the exception is still bounded, but the owner's mandate stands regardless | Medium |
| A load-induced failure is distinguishable from a deterministic one by the recorded outcome | ASSUMPTION | Contract DEC-02: `aggregate-check-timed-out` or a timeout reason; the corpus shows 15 timed-out against 7 failed outcomes on 2026-12-17 and 0 against 8 on 2026-12-18 (readiness Reproduction) | A load-induced `aggregate-check-failed` classifies non-environmental and waits for a prompt, as today; a deterministic timeout would be re-admitted twice and then blocked | Medium |
| The conclusion a gate stop reaches is contingent on the host, so the same context can reach another conclusion when the host quiets | ASSUMPTION | The ticket's Why and the 2026-12-19 retrospective (a resume 2 h 50 min after a peak window ended) | A re-admission would repeat the conclusion at the prefill cost, bounded at two; the cool-down arm already accepts this for an unchanged host | Medium-High |
| The scoped-supersession form is the settled way to move identified clauses without editing the predecessor | FACT | ODR-0004 DC-5, lines 203-205; ODR-0007 line 496; TDR-0082, TDR-0087, TDR-0088, TDR-0092, TDR-0093, TDR-0095 | The form of this record would be wrong and it would be re-authored | High |
| TDR-0052 and TDR-0049 are `Proposed`, unedited, with empty `superseded_by`, and have no binding-register rows | FACT | TDR-0052 lines 58-59; TDR-0049 lines 59-60; `doc/decisions/00-register.md` (read 2026-12-20) | The register would owe a row, or a status note | High |
| The ticket's AC-02 is the owner's mandate and PM routes the record with no further human input | FACT | Ticket GH-596, owner-authored; `readiness-iter-1.md`, Decision routing | This record would decide on its own authority, which it does not have | High |
| No proof of contract revision 2 asserts the accounting, the attempt-record counts or the stale-outcome negative, and no command runs the three restating suites | FACT | `chg-GH-596-contract.yaml` PROOF-01 to PROOF-15 and `work.commands`, revision 2 | The constraints would be verified by assertion rather than by a proof | High |
| The prompt a re-admitted session receives makes it re-run the gate battery | TO-CONFIRM | Contract DEC-03 is silent; RFIND-05 names it | A re-admitted run that records no failed outcome ends the invocation as non-environmental under C-1 and spends no second re-admission; the battery is not re-run and the lane ends with its delivered classification | Medium |
| The gate behaves as recorded on a live host, where the 1-minute load average read 8.10 on a 16-thread host at review time | TO-CONFIRM | `readiness-iter-1.md`, Reproduction; no production run has occurred | Under sustained load the cool-down arm spends the two re-admissions after two cool-downs and then blocks, which is the ticket's bounded outcome | Medium |
| The id TDR-0097 is free when this record lands | TO-CONFIRM | verified at authoring time on 2026-12-20 against `doc/decisions/TDR-*.md` and the index, both ending at TDR-0096 | A sibling lane landing its own TDR-0097 first renumbers the record that lands second | Medium |

## Mental Models & Techniques Used

- **First principles:** what must be true before a stopped lane is resumed without a person? (i) the stop's cause is a recorded fact of the run that stopped, not a guess from the ambient host and not the previous stop's record; (ii) the cause is one a later instant can change; (iii) a declared condition is verified before the resume, a quiet host or the cool-down elapsed; (iv) the number of resumes is bounded and counted durably; (v) the count means one thing. C-1 is (i) to (iv); C-3 is (v).
- **Inversion:** how does an automatic resume become a token burn? Resume on any failure (ALT-1); resume on the previous stop's evidence (the reference-instant binding); resume without a bound (the two and the blocker); count it in a budget that means something else (ALT-2 and ALT-3); or let it write the stall loop's records (C-3). C-1 to C-4 exclude exactly these.
- **Second-order thinking:** counting a re-admission as a restart would reach three readers at once: cross-invocation restart admission, which reads the persisted restart count and refuses nothing but re-keys a stall to `max-restarts` (TDR-0052 C-8); the supervisor, whose own bound reads the same records; and the economics ledger, whose reason would be false. A host-load retry would then silently spend the liveness budget. And the two counters must be readable together: an invocation's history is `restartsConsumed` plus `readmissionCount`, and at the defaults one invocation can run at most six sessions, the first, up to three stall restarts and two re-admissions, interleaving freely.
- **Systems thinking:** the exception joins the gate recorder (the recorded outcome), the truth read (the gate-stop fact), the lane record (the stop record and the count), the loop (the wait and the resume), the configuration (the threshold and the cool-down), the host (the load and the clock) and the blocker (the bound spent). Each join can lie: a classification read from ambient load or a stale outcome; a resume taken before the condition holds; a count that resets silently between records; a lane that reads stopped while its invocation waits. The rule places one condition at each join.
- **5 Whys (on "a lane waits hours at the gates state"):** no automatic resume, because the loop ends on any clean exit, because TDR-0052 C-1 makes terminality unconditional, because the rule was written against re-prompting a concluded session, because a stop carried no typed cause that could tell a contingent conclusion from a determined one. The fix is therefore a typed cause plus a bounded exception, not a loosened terminal rule.
- **Checking a consequence against the records it writes:** the first draft left the stop record's state to the contract while requiring one terminal record per classification; the two together with the closed state vocabulary leave only `active`, so the state is a consequence of this record, and the write point it needs is TDR-0049's to amend. A rule is checked against every record it must write, not only against the clause it sets out to move.
- **Scope discipline:** the amendment moves two clauses of TDR-0052 with their restatements and one write-point sentence of TDR-0049; every clause that defines or accounts a restart is left as delivered.

## Alternatives Considered

### Per-Alternative Constraint-Compliance Evaluation

| | C-1 typed, bound to the run, conditioned, bounded | C-2 non-environmental terminal | C-3 not a restart | C-4 one attempt record | C-5 restart rules stand | C-6 park, lease, battery unchanged |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 prompt-only resume | ❌ | ✅ | ✅ (vacuous) | ✅ | ✅ | ✅ |
| ALT-1 any failed gate stop is re-admission-eligible | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| ALT-2 a re-admission is a restart with a third reason | ✅ | ✅ | ❌ | ✅ | ❌ | ✅ |
| ALT-3 a re-admission consumes an ordinal, appends no record | ✅ | ✅ | ❌ | ✅ | ❌ | ✅ |
| ALT-4 the stop is a queue park with a new cause | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| ALT-5 selected: a bounded continuation counted on the lane record | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

Legend: ✅ passes · ❌ fails · (vacuous) passes because no re-admission exists. Every constraint is `Negotiable: no`, so no accepted-risk exception exists and no driver score rescues a failing option. ALT-2 and ALT-3 fail the same two constraints by design: both count a re-admission in the restart budget, and they differ only in whether they also write a false record; the matrix does not separate them, the prose under each does.

### Alternative 0 — Do Nothing: Keep the Terminal Rule Unqualified, a Prompt Resumes the Lane

- **Eligibility:** Not eligible (fails C-1).
- **Summary:** Leave TDR-0052 C-1 and DC-2 as they stand; an environmental gate stop ends the invocation and only an operator's `--resume-prompt` continues the lane.
- **Constraint compliance:** Passes C-2 to C-6 because nothing changes. Fails C-1: no clean exit is ever re-admitted, so the typed, conditioned and bounded exception the ticket mandates does not exist.
- **Driver fit:** Ranks last on driver 1 and first on driver 2 only; the token cost is paid by a person's attention and the waits are the ticket's measurement.
- **Pros:** Zero change; the current-truth restatements stay true as written; no record is needed.
- **Cons:** It is the gap: 24.3 lane-hours of gates-state waits in one window, by the ticket's figures, each ended by a driver prompt.
- **Why rejected:** The owner mandated the exception in AC-02, and the measured waits are the incident TDR-0052 line 52 requires for the reopening.

### Alternative 1 — Any Failed Gate Stop Is Re-Admission-Eligible

- **Eligibility:** Not eligible (fails C-1, C-2).
- **Summary:** Amend C-1 so that any clean exit whose truth read carries a failed gate outcome at the `gates` state may be re-admitted under the eligible-at wait, without classifying the cause.
- **Constraint compliance:** Passes C-3 to C-6. Fails C-1: the exception is not typed to a recorded environmental cause. Fails C-2: a deterministic test failure would be re-admitted, which is a non-environmental stop resumed by this path.
- **Driver fit:** Simplest rule to state; ranks last on driver 4, because every red battery would cost two more prefill re-pays and two more battery runs before the blocker that is published today.
- **Pros:** One rule; no classifier; no debate about the signal's reach.
- **Cons:** It is the re-prompt loop TDR-0052 was written against, at bounded but pointless cost.
- **Why rejected:** It generalizes the exception into the rule. The typed cause is what keeps TDR-0052's driver 2 true for every other stop.

### Alternative 2 — A Re-Admission Is a Restart with a Third Reason

- **Eligibility:** Not eligible (fails C-3, C-5).
- **Summary:** Treat the environmental resume as a loop restart: consume one restart ordinal, append one `economics.restart` with a new reason such as `gate.environmental`, and let `lane.restart-budget` bound it.
- **Constraint compliance:** Passes C-1, C-2, C-4 and C-6. Fails C-3 by construction. Fails C-5: it adds a third value to the closed restart-reason vocabulary, which TDR-0052's revisit trigger at line 54 says is "reopened, never widened locally", and it re-keys the delivered bound, since the ticket's two would have to share a key whose default is three.
- **Driver fit:** Appears to serve driver 3 by reusing one ledger; fails it, because the ledger's reason vocabulary would carry a cause its producers never meant, and fails driver 2.
- **Pros:** One accounting surface; the re-admission visible wherever restarts are.
- **Cons:** The persisted count is read by cross-invocation admission and by the supervisor, so a host-load retry would silently spend the liveness budget; an operator who lowers `lane.restart-budget` to limit stall retries would also limit environmental ones; and the bound would no longer be two.
- **Why rejected:** It moves three delivered contracts to avoid one new counter on a record that already carries the stop fields.

### Alternative 3 — A Re-Admission Consumes an Ordinal and Appends No Record

- **Eligibility:** Not eligible (fails C-3, C-5).
- **Summary:** Count the re-admission in `restartsConsumed` and the envelope's `restarts`, but append no `economics.restart`, so the closed vocabulary is untouched.
- **Constraint compliance:** Passes C-1, C-2, C-4 and C-6. Fails C-3. Fails C-5: it breaks TDR-0052 C-4's identity "one consumed ordinal equals one `economics.restart` and one persisted count increment", so the persisted count and the lane's ordinal drift apart.
- **Driver fit:** Ranks last on driver 3; a budget that drifts from its own records is the outcome TDR-0052's inversion names.
- **Pros:** No new reason; the smallest visible change.
- **Cons:** The next invocation reads a persisted count the lane's ordinal disagrees with, and a stall after two re-admissions would be re-keyed `max-restarts` at the ordinal while the economics ledger shows no restart.
- **Why rejected:** It is ALT-2's coupling without ALT-2's honesty.

### Alternative 4 — The Stop Is a Queue Park with a New Cause

- **Eligibility:** Not eligible (fails C-6).
- **Summary:** Record the environmental stop as a queue park with a seventh park cause and let the delivered park recovery and resume path re-admit the lane when a clear condition is observed.
- **Constraint compliance:** Passes C-1 to C-5, since a park resume consumes no ordinal. Fails C-6: the queue park cause vocabulary is a closed six-cause set with a paired condition map that the scheduling engine and the queue parsers read, the ticket's "Not to do" forbids changing the peak-window park and resume path, and the contract's NG-06 repeats it.
- **Driver fit:** Follows a paved road into the one path the change fences off; ranks last on driver 2.
- **Pros:** Reuses the delivered park, recovery and resume machinery and its operator surfaces.
- **Cons:** It widens a closed vocabulary and touches the path the ticket declares unchanged.
- **Why rejected:** The contract's `parked:environmental` and `parked:non-environmental` are reason labels on the lane's stop record, a naming choice the contract owns (RFIND-04); they do not make the stop a queue park, and this record keeps them out of the queue vocabulary.

### Alternative 5 — Selected: A Bounded Continuation Counted on the Lane Record

- **Eligibility:** Eligible (passes C-1 to C-6).
- **Summary:** A clean session exit stays terminal, with one exception. When the observed run end's truth read carries a failed recorded gate outcome, recorded after this iteration's gate-stop reference instant, at the `gates` state, that classifies environmental, and the lane's `readmissionCount` is below two, the invocation appends an `active` stop record carrying the typed cause, park reason and eligible-at condition, waits without a session while the condition does not hold, resumes the recorded session once it holds, and increments `readmissionCount`. A re-admission is a continuation and not a restart: no ordinal, no `economics.restart`, no `restart-budget`. A further environmental stop at two publishes one blocker and performs no third resume. A non-environmental stop records its cause with no eligible-at condition and ends the invocation as delivered.
- **Constraint compliance:** C-1 by a trigger read from an outcome the stopped run recorded, a wait gated on the declared condition, a bound of two and a blocker at the bound; C-2 by a rule that names one cause and leaves every other clean exit on the delivered path; C-3 by a count that lives only on the lane record; C-4 by a continued iteration that appends no attempt record and no terminal record, and a terminal classification that appends one; C-5 by leaving every clause that defines or accounts a restart as delivered; C-6 by touching neither the park path, the lease rules nor the battery.
- **Driver fit:** Ranks first on every driver.
- **Pros:** The measured waits end without a prompt for the one cause a later instant can cure; the restart budget and its ledger keep one meaning; the exception is typed, bound to its run, conditioned, bounded and terminal; the current-truth restatements take one scoped qualifier instead of a rewrite.
- **Cons:** TDR-0052 C-1 and DC-2 stop being self-contained; each re-admission re-pays the recorded session's prefill; the cool-down arm may resume into an unchanged loaded host; a misclassified deterministic timeout is resumed twice before the blocker; an invocation can run up to six sessions at the defaults; a waiting lane reads `active` although no session runs; and two counters must be read together to reconstruct one invocation.
- **Why chosen:** It is the only alternative that satisfies every constraint while keeping TDR-0052's restart accounting intact.

## Decision

- **Decision:** Adopt **ALT-5**. TDR-0052 C-1 and DC-2, with their restatements named in D-2 and D-4, and TDR-0049 DC-2's write points, named in D-3, are amended by scoped supersession for a recorded environmental gate stop; every other clause of both records stands unamended here, and TDR-0088's amendment of TDR-0052 DC-4 stands.
- **Rationale (tied to drivers):** The trigger is an outcome the stopped run recorded, not the ambient host and not the previous stop, and the resume waits for a declared condition (driver 1, with the cool-down arm as its accepted cost). Exactly two clauses of TDR-0052 and one sentence of TDR-0049 move, with their restatements (driver 2). The re-admission is counted where the stop is recorded and nowhere else, so an ordinal still means a liveness recovery and a reader needs two counters, not a decoder (driver 3). The bound is two and the third stop asks a person, which spends the least per lane recovered among the eligible alternatives (driver 4). The rule reads an injected load reader and clock (driver 5). The records that own the moved rules are amended, not edited (driver 6).
- **Decider:** Juliusz Ćwiąkalski, at the GH-596 pull-request review. The AI recommends and does not accept.
- **What the human decider accepts at the pull-request review:** (1) the amendment of TDR-0052 C-1 and DC-2 with their restatements, including the "one iteration" reading of C-8 and DC-8, and of TDR-0049 DC-2's write points, for a recorded environmental gate stop only; (2) the rejection of ALT-1 to ALT-4; (3) the accepted risks recorded under Trade-offs, chief among them that the cool-down arm resumes without the host having changed, that each re-admission re-pays the prefill context, that a misclassified deterministic timeout is resumed twice before the blocker, that under sustained load the bound is spent after two cool-downs, and that a waiting lane reads `active`; and (4) the boundary that the classification signal, the re-admitted prompt, the wait's cadence and the two defaults are the contract's decisions and are not re-decided here.
- **Conditions for revisit:** the `revisit_triggers` of the front matter; `review_date` is set on acceptance for the first post-implementation retrospective.

### D-1: The rule, stated exactly

**Definitions:**

- A **clean session exit** is an iteration whose run end is observed and whose collection produced a classified outcome, as opposed to a stall still current at collection or a harness-reported timeout.
- Each iteration has a **gate-stop reference instant**: the instant the run path captures from the injected clock immediately before that iteration's harness call, on every iteration, whether the call is a spawn or a resume. It is a separate capture from the ladder's **resume reference instant**, which step 5 of the dispatch-engine page defines for a resume iteration only (`feature-dispatch-engine.md:128`) and TDR-0088 D1 uses for the resumed run's start wait. On base only that resume-only capture exists (`packages/core/src/app/dispatch.ts:1724-1731`: "A fresh spawn is not a resume and captures none"), so the first gate stop of an ordinarily started invocation, which falls on the fresh-spawn iteration, has no instant to bind an outcome to. The gate-stop reference instant closes that gap and alters nothing of the ladder's: TDR-0088 C-5 (a fresh-spawn iteration is unchanged, `Negotiable: no`, lines 170-175), the step-5 sentence and `lane.resume-start-bound` stand as delivered. A composition that supplies no gate-stop reference instant selects no recorded outcome, so the trigger cannot fire on an unbound read.
- An **environmental gate stop** is a clean session exit at the `gates` state whose truth read carries a failed recorded gate outcome, recorded after that iteration's gate-stop reference instant, that classifies environmental. The classification signal is the contract's (DEC-02): a recorded `aggregate-check-timed-out` verdict, or a failed gate reason naming a timeout. This record requires that the signal be an outcome of the run that stopped, which is what the gate-stop reference instant binds; it does not re-decide which outcomes qualify.
- The **eligible-at condition** is the ticket's OR of two declared facts: host load strictly below `lane.environmental-load-threshold`, or the declared `lane.environmental-cool-down` elapsed since the stop. Its values are the contract's (DEC-04). The second arm is a fallback that does not require the host to have changed.
- A **re-admission** is the resume of the recorded session that follows an environmental gate stop once the condition holds. A **restart** keeps its TDR-0052 meaning: one ordinal, one `economics.restart` with reason `watchdog.liveness-stalled`, after a corroborated stall or a harness-reported timeout, bounded by `lane.restart-budget`.

**The rule:**

1. **Trigger.** A clean session exit ends the invocation with its derived result, except when the observed run end's truth read carries a failed recorded gate outcome at the `gates` state, recorded after this iteration's gate-stop reference instant, that classifies environmental. Only that exit is re-admission-eligible. A stop at any other state, a non-gate failure, a refused session, a harness-reported premature end, and an exit whose only failed outcome predates its own gate-stop reference instant are not. A re-admitted run that records no failed outcome is therefore not an environmental gate stop, whatever the previous stop recorded.
2. **Record.** The invocation appends one `dispatch.lane` record with `state: "active"` carrying the typed stop cause, the park reason and the lane's current `readmissionCount`; the eligible-at condition is carried only on an environmental stop, and a non-environmental gate stop records its cause and park reason and no condition. The record is `active` because the invocation has not reached a terminal classification (C-4) and the state vocabulary is closed. Its field shape is the contract's (DEC-01); this record requires that the count be durable on the lane record and travel on each later record of the invocation, so the bound is read from the lane and not from memory.
3. **Wait.** While the condition does not hold, the invocation performs no resume and publishes no blocker. The wait reads the host load and the clock on the injected cadence and starts no gate battery. It renews the lease as the run path's other in-invocation waits do, at the derived renewal cadence `min(lane.liveness-interval, queue.lease-ttl / 2)`, because C-6 keeps the lease rules and no new wait rule is introduced; a lease lost in the wait takes the delivered lost-lease answer, `dispatch.state-unverified`, with no re-admission and no terminal record over a successor's active record. The cadence's value is the contract's.
4. **Re-admit.** Once the condition holds and `readmissionCount` is below two, the invocation resumes the recorded session and records `readmissionCount + 1`. The re-admission consumes no restart ordinal, appends no `economics.restart`, leaves `restartsConsumed` and the envelope's `restarts` unchanged, and appends no attempt record; the acquisition appends its active lane record as every acquisition does, with the iteration ordinal advanced and `restartsConsumed` as it was.
5. **Bound.** A further environmental gate stop found at `readmissionCount` two publishes exactly one typed blocker question and ends the invocation with the classification the delivered derivation gives that session, with one attempt record and one terminal lane record. No third resume is performed.
6. **The resumed iteration.** A re-admitted iteration is a resumed iteration under step 6 of the dispatch-engine page and TDR-0088: it has its own resume reference instant for the ladder's start wait (TDR-0088 D1) and its own gate-stop reference instant for this rule, awaits its run's start under `lane.resume-start-bound`, and enters the stall ladder only as TDR-0088 admits it. A run that does not start ends the invocation with the delivered not-observed outcome; the re-admission was counted when taken, and no further re-admission follows in that invocation. A stall inside a re-admitted iteration is decided by the delivered ladder and consumes an ordinal as in any other iteration.
7. **The non-environmental arm.** A gate stop that classifies non-environmental records its cause and park reason with no eligible-at condition and ends the invocation with its delivered classification and blocker timing. Nothing in this rule reaches it.
8. **Counting.** `readmissionCount` is the only counter of a re-admission. It is never added to a restart ordinal, never written as a restart reason and never read by restart admission. Nothing in this record resets it; a rule that resets it moves the bound of C-1 and is an amendment of this record, not a contract choice.

### D-2: TDR-0052's terminal rule, amended

TDR-0052 C-1 reads: "A session that exits cleanly ends the invocation with its derived result, regardless of the harness-reported outcome and regardless of whether the bound has room. No path restarts a clean exit."

Under this record the clause reads:

> A session that exits cleanly ends the invocation with its derived result, regardless of the harness-reported outcome and regardless of whether the bound has room, with one exception: when the observed run end's truth read carries a failed recorded gate outcome, recorded after that iteration's gate-stop reference instant, at the `gates` state that classifies environmental and the lane's `readmissionCount` is below two, the invocation waits for the eligible-at condition and resumes the recorded session, counting the re-admission on the lane record. No path restarts a clean exit: a re-admission is not a restart and consumes no ordinal.

TDR-0052 DC-2 reads: "The loop never restarts a clean session exit, regardless of the harness-reported outcome or the bound."

Under this record it reads:

> The loop never restarts a clean session exit, regardless of the harness-reported outcome or the bound. It continues one kind of clean exit without restarting it: a recorded environmental gate stop, re-admitted at most twice under D-1.

TDR-0052 C-8 reads, in part: "the dispatch runs one iteration, and only a stall in that iteration produces `max-restarts`"; DC-8: "A dispatch admitted with a persisted count at or above `lane.restart-budget` still runs exactly one iteration". Their rule, that the count gates restarts and never admission, stands. Under this record the sentence reads:

> The dispatch runs one iteration, which continues under the environmental gate stop exception into at most two re-admissions when its clean exit is one, none of them a restart and none producing `max-restarts`; only a stall in that iteration produces `max-restarts`.

Four restatements follow the same reading. TDR-0052's Alternative 5 summary, "Clean exit terminal; only a corroborated stall or harness timeout is restart-eligible", gains the exception and keeps its second clause true. Its Constraint Compliance Attestation's "C-1: the terminal rule is unconditional" reads "unconditional outside the environmental gate stop", and its "C-8: a count at or above the bound admits one iteration" reads as the sentence above. Its Verification Criteria's first line, "Clean exit with a bound of 3 and one attempt: iterations = 1", and its at-or-above-bound lines hold for every clean exit that is not an environmental gate stop, and an environmental gate stop at that admission still appends zero `economics.restart` and zero exhaustion records. TC-LOOP-004's matrix keeps its four harness outcomes, none of which is a gate stop classified from a recorded outcome.

### D-3: Why a re-admission is not a restart, and the write point it needs

1. **By definition.** TDR-0052 fixes a restart by its cause (C-2, DC-3), its record (C-4) and its bound (C-5, DC-6). A re-admission has another cause, a completed session whose own run recorded a failed gate outcome under host load; it has no stall to record; and its bound is the ticket's two.
2. **By record honesty.** `economics.restart` carries `watchdog.liveness-stalled`. Appending it for a session that completed and never stalled writes a cause that did not occur, which is the false record TDR-0052's driver 4 exists to prevent.
3. **By the predecessor's own trigger.** A third reason reopens the closed vocabulary and the supervisor's producer rules, and TDR-0052 line 54 says that is never done locally. A change whose ticket forbids touching the park path and the lease rules is not the change that reopens the restart ledger.
4. **By the readers of the count.** Cross-invocation restart admission and the supervisor read the persisted restart count (TDR-0052 C-8). A re-admission counted there would spend the liveness budget on a host condition, and an operator's `lane.restart-budget` would silently bound two different things.
5. **By precedent.** The run path already resumes a recorded session automatically with no ordinal: the preserved peak-park episode (step 9), beside the operator resume (step 6; C-6, DC-7). Ordinal consumption follows the post-stall cause, not the resume act. The re-admission follows that line.

**On the word "restart".** TDR-0052's own revisit trigger frames any reopening of C-1 as making a clean exit "restart-eligible". This record keeps the word for the ordinal, record and bound triple, and names the continuation a re-admission so that the clauses that account a restart stay closed. A reader who takes "restart" to mean any resume after a clean exit should read C-2 and DC-3 as amended in scope by D-2 and not only as retained; under this record's definition they are retained, and D-4 says both.

**TDR-0049 DC-2, amended in scope.** DC-2 reads: "Exactly one `active` append when a fresh spawn or a resume yields a session handle, before any evidence is collected; exactly one `terminal` append carrying the final token and outcome when the dispatch reaches its final classification. A stalled iteration that is restarted appends no terminal record ... A pre-session refusal appends no lane record." (line 273). Under this record the write points read:

> Exactly one `active` append when a fresh spawn or a resume yields a session handle, before any evidence is collected; one further `active` append when a lane stops at the gates state and the invocation continues, carrying the typed stop cause, park reason, eligible-at condition and `readmissionCount`, with no token and no outcome; exactly one `terminal` append carrying the final token and outcome when the dispatch reaches its final classification. A stalled iteration that is restarted appends no terminal record, and a re-admitted stop appends none either. A pre-session refusal appends no lane record.

The stop append is `active` by consequence, not by preference: C-4 allows one terminal record, at the final classification, and the lane states are closed, so a stop whose invocation continues has only `active` to take. TDR-0088 names this clause and, by its PM ruling R6, leaves it unamended while the specification narrows the terminal write on three arms; this record amends it because the stop append is a write point DC-2 does not have, and the amendment is that one sentence. TDR-0049's read shape, ownership and honest-failure clauses (DC-1, DC-3 to DC-5) stand.

### D-4: TDR-0052, every clause and its disposition

TDR-0052 is in `links.supersedes`; its file is not edited, its status stays `Proposed`, and `superseded_by` is not set, in the register's scoped-supersession form. Each disposition applies to an environmental gate stop only; on every other iteration each clause reads as delivered, as TDR-0088 D6 records for resumed iterations.

| TDR-0052 clause | What it says | Disposition | What reads on an environmental gate stop |
|---|---|---|---|
| Summary | The bounded loop; a clean exit always terminal; the stall-only restart; the restart and exhaustion acts; the attempt cardinality | **Amended in scope** | "A clean session exit is always terminal" carries the exception of D-2; every restart sentence is unchanged. TDR-0088 amends the same summary's short-circuit sentence; the two amendments touch different sentences |
| C-1 (a clean session exit is always terminal) | A clean exit ends the invocation with its derived result; no path restarts it | **Amended** | D-2: the invocation waits and re-admits, at most twice; no path restarts it |
| C-2 (only a corroborated stall or a harness-reported timeout is restart-eligible) | Restart eligibility is the stall or the harness timeout; a completed session is not restart-eligible on that basis | **Retained; reads amended in scope under the wider sense of "restart" (D-3)** | A gate stop is not restart-eligible and is not restarted; it is re-admitted under D-1 |
| C-3 (exactly one attempt record per dispatch that reaches classification) | One attempt record at the terminal classification; none for a restarted stalled iteration | **Retained** | A re-admitted stop is not a terminal classification and appends none; the end appends one |
| C-4 (one consumed ordinal is one `economics.restart` and one increment) | One ordinal, one record with reason `watchdog.liveness-stalled`; no new reason | **Retained** | No ordinal and no record are produced by a re-admission |
| C-5 (the bound is `lane.restart-budget`, default 3) | The delivered bound and its default | **Retained** | Unchanged; the re-admission bound is two and separate |
| C-6 (an operator resume consumes no ordinal) | A `--resume-prompt` continuation is not a restart | **Retained** | Unchanged; the re-admission follows the same line |
| C-7 (every iteration runs inside the same invocation) | One lease, one attempt identity, one envelope | **Retained** | The wait and the re-admitted iteration run inside the same invocation |
| C-8 (the persisted restart count gates restarts, never admission) | An admission at or above the bound is never refused and runs one iteration; a clean exit keeps its classification | **Retained in rule; its "one iteration" amended in scope** | The count still gates restarts and never admission; the one iteration continues into at most two re-admissions when it is an environmental gate stop, with zero `economics.restart`; only a stall produces `max-restarts` |
| DC-1 (one invocation owns the loop) | Each iteration is "spawn or resume, watch, collect, terminate if stalled, derive truth, decide" | **Amended in scope** | After decide, one arm waits and resumes again without a terminate and without an ordinal. TDR-0088 amends the same clause's terminate and decide steps; the two amendments touch different steps |
| DC-2 (a clean exit is always terminal) | The loop never restarts a clean session exit | **Amended** | D-2: it continues one kind of clean exit without restarting it |
| DC-3 (only a corroborated stall or a harness timeout is restart-eligible) | A harness-reported timeout is a terminal stall for decision purposes | **Retained; as C-2** | Unchanged; a recorded gate timeout is an environmental cause, not a stall |
| DC-4 (the stall ladder) | The short-circuit set; the restart arm; the exhaustion record | **Retained; amended by TDR-0088, not here** | Unchanged; the ladder is consulted on a stall only, never on a gate stop |
| DC-5 (the attempt record is terminal-only) | One attempt record at the terminal classification | **Retained** | Unchanged |
| DC-6 (the bound and its default) | `lane.restart-budget`, default 3 | **Retained** | Unchanged |
| DC-7 (operator resume is not a restart) | A `--resume-prompt` continuation consumes no ordinal | **Retained** | Unchanged |
| DC-8 (the count gates restarts, never admission) | An admission at or above the bound runs exactly one iteration | **Retained in rule; as C-8** | As C-8 |
| The recorded divergence on an unverified stall | An unverified stall is terminal with no ordinal consumed | **Retained** | Unchanged |
| Revisit trigger at line 52 (a clean exit made restart-eligible reopens the rule with an incident) | The condition of any reopening | **Discharged for this exception** | The incident is the measured gates-state waits; the reopening is bounded to a recorded environmental cause |
| Revisit trigger at line 54 (a second restart reason) | The reason vocabulary is never widened locally | **Honoured, not fired** | No reason is added; the re-admission has no restart record |
| Alternative 5 and the attestation | The selected design's summary and its compliance statement | **Retained; its clean-exit and C-8 sentences read as D-2 states** | As C-1, DC-2 and C-8 |
| Implementation Plan item 2 (the terminal rules' order) | "DC-2 first, then the stall ladder"; for a completed session, the derivation without the ladder | **Amended in scope** | Before the derivation, one completed-session arm decides the gate stop: a re-admission-eligible stop waits instead of deriving; every other completed session derives as delivered. TDR-0088 amends the same item's stall-ladder order; the two amendments touch different steps |
| Implementation Plan item 5 (Lane) | One active record per acquired session and "exactly one terminal record at the dispatch's final classification" | **Amended in scope** | A stop whose invocation continues appends one further active record (D-3); the terminal record stays one. TDR-0088 amends the same item's terminal-record timing; the two amendments touch different records |
| Verification (the clean-exit line and the at-or-above-bound lines) | A clean exit at bound 3: one iteration; admitted at or above the bound with a clean exit: one iteration | **Amended in scope** | True for every clean exit that is not an environmental gate stop; an environmental gate stop re-admits at most twice with zero `economics.restart` and zero exhaustion records |
| Verification (the short-circuit, unverified-stall and terminate-incapable rows) | Verdict-set members, `state-unverified`, no second session | **Retained** | Unchanged |
| Drivers 1 to 7, Trade-offs, Unresolved Questions | Parity; never re-prompt a stopped session; record honesty; accounting integrity | **Retained** | Driver 2 is served by the trigger and the condition, driver 4 by D-3 |

TDR-0088's D6 rows for C-1 and DC-2 recorded both as retained with their instant narrowed. That statement stays true of TDR-0088; this record is the amendment it declined to make. The two amendments are disjoint in their primary clauses: TDR-0088 moves TDR-0051 DC-4 and TDR-0052 DC-4, this record moves TDR-0052 C-1, DC-2 and the "one iteration" of C-8 and DC-8. Both mark the Summary, DC-1 and Implementation Plan items 2 and 5 "amended in scope", on different sentences and steps, and neither contradicts the other.

### D-5: The neighbouring records and pages this record does not amend, and the pages to reconcile

- **TDR-0053 DC-1**, the derivation ladder over completed-session truth, is unchanged: it runs at the invocation's terminal classification, whether that follows a non-environmental stop, a re-admitted run with no new failed outcome, or a blocker at the bound.
- **The scoped-supersession register row is not owed:** neither TDR-0052 nor TDR-0049 has a row in `doc/decisions/00-register.md`, as TDR-0088 records for the first.
- **The gate-outcome identity of TDR-0094** is consumed, not amended: its reuse is green-only, so a failed outcome is always a fresh record, and a re-admitted run's battery appends its own outcome. The selection rule that binds a failed outcome to the run that recorded it is the contract's (DEC-02; RFIND-02).
- **Pages and suites to reconcile in GH-596 PH-03 and the contract revision, each with one scoped qualifier and a citation of this record, never a rewrite:**
  - `doc/spec/features/feature-dispatch-engine.md`, step 10 (`:133`) and the admitted-iteration sentence (`:166`): "a clean session exit is always terminal" and "still runs once" gain "except a recorded environmental gate stop, re-admitted at most twice (TDR-0097)"; step 7 and the record step state the active stop record, its fields and the count; step 9's park path is unchanged. Step 5's capture sentence (`:128`) keeps its resume-only rule for the ladder and gains one sentence: a gate-stop reference instant is captured from the injected clock before every harness call, spawn or resume, and is not the ladder's instant (D-1). The stall-ladder heading (`:158`) cites TDR-0052 for the ladder and needs no change.
  - `doc/spec/features/feature-session-lifecycle-economics.md` (`:195`): the edge case gains the same qualifier, and the page states that a re-admission appends no `economics.restart` and consumes no ordinal, so the dispatch family's restart record keeps its single cause.
  - `doc/quality/test-specs/test-spec-dispatch-engine.md` (`:72`, `:379-380`): the clean-exit scenario keeps its four harness outcomes and names the environmental gate stop as the exception, with its own case; the suite list gains the accounting assertions.
  - `doc/spec/features/feature-verify-gates.md` (`:161-166`): the page states that an outcome recorded by the stopped run is the classification input of an environmental gate stop; the recorder, its payload and its verdicts are unchanged.
  - `doc/guides/change-lifecycle.md` (the `gates` state): the guide states that a lane stopped at `gates` on an environmental outcome is re-admitted by the engine at most twice and that a blocker follows the bound.
  - `packages/core/src/app/dispatch.ts` (`:1682-1685`): the loop's comment carries the exception. `packages/core/src/contracts/dispatch.ts` (`:738`): the state comment gains the stop append.
  - `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts` (`:762`), `tests/behaviour/dispatch-restart-budget.test.ts` (`:9`, `:38`) and `tests/behaviour/dispatch-token-closure.test.ts` (`:68`): their titles, headers and comments stand as the non-gate-stop rows; the environmental rows live in the contract's suites, and the three suites join a command.

### D-6: What the contract revision owes

The contract is reopened through the PM after this record lands (RFIND-01's remediation target). It owes:

1. A `DEC-` that cites this record for the exception and its accounting, and a sentence in DEC-03 that a re-admission consumes no restart ordinal and appends no `economics.restart`.
2. The gate-stop reference instant in DEC-02 and API-04, captured on every iteration before its harness call, spawn or resume, and separate from the ladder's resume-only capture, with three proofs: the negative, a clean exit whose only failed outcome predates its gate-stop reference instant, including a re-admitted run that records none, is non-environmental, takes no re-admission and ends the invocation; the first-stop binding, a fresh-spawn iteration's gate stop selects only an outcome recorded after its own gate-stop reference instant, and a composition that supplies no instant selects none; and the fresh-spawn ladder path unchanged, with `tests/behaviour/dispatch-resume-observation-core.test.ts` in a declared command.
3. The stop record's state in DEC-01: `active`, with no token and no outcome, per D-1 and D-3.
4. Proof obligations, `requiredForMerge: true`, for C-3, C-4 and C-5: zero `economics.restart` and an unchanged `restartsConsumed` and `restarts` across a re-admission; set equality of `ECONOMICS_RESTART_REASONS`; the attempt-record and terminal-record counts; a stall inside a re-admitted iteration consuming one ordinal and appending one `economics.restart`.
5. A `work.commands` entry that runs the parity stall-loop, restart-budget and token-closure suites, so C-2 and the `:166` restatement are proven by a command and not only by the aggregate.
6. `goal.docs` and AC-06 gain `doc/spec/features/feature-session-lifecycle-economics.md` and the dispatcher test-spec page, and PH-03's paths gain the reconciliations of D-5.
7. The declared paths for this record and its index row, so the commit primitive stages them together; at revision 2 it stages the index alone and leaves the record a stray.

### Constraint Compliance Attestation

ALT-5 satisfies C-1 through C-6. C-1: the trigger is a gate outcome the stopped run recorded after its gate-stop reference instant, the resume waits for the declared condition, the bound is two and the third stop publishes one blocker with no resume. C-2: a non-environmental stop records no condition, is not re-admitted and ends as delivered; TC-LOOP-004, the restart-budget and the token-closure cases stand. C-3: no ordinal, no `economics.restart`, no `restart-budget` consumption, `restarts` unchanged, the count only in `readmissionCount`, the vocabulary closed. C-4: one attempt record at the terminal classification, none for a re-admitted stop, one terminal record, and therefore an active stop record. C-5: every clause that defines or accounts a restart, the ladder, and TDR-0088's admission are untouched; C-8 and DC-8 keep their rule. C-6: the park path, the lease rules and the battery are untouched, the stop is not a queue park, and the wait renews by the delivered rule. No accepted-risk exception is claimed. The amendments of TDR-0052 C-1, DC-2 and the "one iteration" of C-8 and DC-8, and of TDR-0049 DC-2's write points, are scoped supersessions of the predecessors' constraints, not violations of this record's: a `Negotiable: no` constraint of a delivered record is moved by a successor record that names the clauses, in the form the repository settles on, and never by a change that contradicts it silently. The verification of C-2 to C-5 is owed by the contract revision as D-6 lists; at revision 2 no proof asserts the accounting, and this record does not claim otherwise.

### Adversarial challenge

An independent `@decision-critic` pass was commissioned under D10 on the first draft of this record. **Verdict: REWORK**, with the direction found sound ("not a restart is substantive accounting, not a naming dodge; ALT-2 and ALT-3 would be less honest") and five major findings, four minor or note findings, and a declared independence caveat: the critic runs one model family and is a first-pass check, not independent assurance. The verdict was accepted, not overridden. Each finding and its disposition:

- **CR-1 (major), C-8 and DC-8 mislabelled "unchanged".** Both say an admission at or above the bound runs one iteration, and the exception lets that iteration continue into two re-admissions. Disposition: C-8 and DC-8 are now "retained in rule; 'one iteration' amended in scope" in C-5, D-2, D-4 and the attestation; `feature-dispatch-engine.md:166`, `dispatch-restart-budget.test.ts:9`, `:38` and `dispatch-token-closure.test.ts:68` are named in Context and D-5.
- **CR-2 (major), verification claimed for proofs that do not assert it.** No proof of revision 2 asserts the accounting or the record counts, and no command runs the three restating suites. Disposition: the Verification fields of C-2 to C-5 state what is owed, and D-6 requires the obligations as `requiredForMerge` and a command for the three suites.
- **CR-3 (major), "a verified change in the host" overstated the OR condition.** The cool-down arm resumes with the host unchanged. Disposition: driver 1, the definitions, the accepted risks and the customer impact now state the OR honestly, and the cool-down arm is an accepted risk the decider owns.
- **CR-4 (major), the trigger was not bound to the run that stopped.** A re-admitted run could be classified from the previous stop's outcome. Disposition: C-1 and D-1 bind the outcome to the iteration's reference instant, with the negative proof owed in D-6; the TDR-0094 reuse is noted as green-only, so the stale-outcome risk is the truth read's selection, which RFIND-02 names. The instant that draft defined was itself undefined on a fresh-spawn iteration, which the next entry corrects.
- **CR-5 (major), a half-decided boundary.** The stop record's state, the wait's lease rule and the count's lifetime were called the contract's while the record's own constraints settled them. Disposition: the stop record is `active` by consequence of C-4 and the closed states, TDR-0049 DC-2 is amended in scope and TDR-0049 joins `links.supersedes`; the wait's lease renewal is stated in D-1 as a consequence of C-6; a reset of the count reopens C-1 and is a revisit trigger, not a contract choice.
- **CR-6 (minor), "disjoint clauses" was true only of the primary clauses.** Disposition: D-4 states that both records amend the Summary, DC-1 and Implementation Plan items 2 and 5 in scope, on different sentences and steps, and carries the two item rows.
- **CR-7 (minor), "delivered blocker timing" had no observable.** Disposition: C-2's verification says so and rests the clause on code review until the contract names an observable (RFIND-07).
- **CR-8 (minor), ALT-4's ground and the NFR's reading.** Disposition: Context quotes the ticket's "Not to do" in full, ALT-4 is grounded in the closed six-cause vocabulary and NG-06, and the NFR's "per environmental stop" is resolved against AC-02 in Context.
- **CR-9 (note), constraint shape and wording.** Disposition: the drivers no longer restate the gates; C-5 is narrowed to the clauses that define or account a restart and retitled; the matrix says ALT-2 and ALT-3 fail alike by design; `:158` is no longer cited as a statement of the clean-exit rule; D-3 states that TDR-0052's own trigger calls the reopening "restart-eligible" and how C-2 and DC-3 read under each sense.
- **RFIND-10 (major, Definition of Ready round 2), the reference instant was undefined on a fresh spawn.** The revision that closed CR-4 bound the trigger to an outcome "recorded after that iteration's reference instant" and defined that instant as captured on every iteration. On base only a resumed iteration captures one (`dispatch.ts:1724-1731`), so the first gate stop of an ordinarily started invocation, which falls on the fresh-spawn iteration, had no bound, and no proof pinned the first-stop binding. Disposition: D-1 now defines a gate-stop reference instant captured from the injected clock before every harness call, spawn or resume, separate from the ladder's resume-only instant, so TDR-0088 C-5 and the step-5 sentence stand unchanged; a composition that supplies no instant selects no outcome; the first-stop proof, the unchanged fresh-spawn ladder and the step-5 reconciliation are owed in D-6 and D-5. No other decision substance moves.

## Trade-offs & Consequences

### Positive Outcomes

- A lane stopped at the gates state by host load is resumed when the host is quiet, without a prompt, for the one cause a later instant can cure; by the ticket's figures this is the largest single class of gates-state waits.
- The restart budget, the `economics.restart` ledger and the supervisor's accounting keep one meaning each, and no operator's `lane.restart-budget` moves or bounds a second thing.
- The exception is typed, bound to the run that stopped, conditioned, bounded and terminal: a recorded cause admits it, a declared condition gates it, two bound it, and a person is asked at the bound.
- The current-truth restatements take one scoped qualifier instead of a rewrite, and TDR-0052 and TDR-0049 stay unedited.

### Negative Outcomes

- TDR-0052 C-1 and DC-2 stop being self-contained; a reader of "a clean session exit is always terminal" must be told the exception, on five pages, in three suites and in the code comment.
- Each re-admission re-pays the recorded session's prefill context and, when the re-admitted prompt re-runs it, the gate battery again; the cost is bounded at two per lane and is not measured by this record.
- **Accepted risk, the cool-down arm.** The eligible-at condition is an OR, so when the host never quiets the second re-admission resumes after the declared cool-down with the host unchanged; under sustained load the bound is spent after two cool-downs, 10 minutes at the default, and then blocks. That is the ticket's bounded outcome and a shorter wait than a prompt, not a cure for a loaded host (RFIND-06).
- A deterministic failure misclassified as environmental is resumed twice before the blocker; the recorded-outcome trigger narrows the class but does not empty it (RFIND-03).
- A lane waiting on its condition reads `active`, as if delivering, although no session runs; the additive `gateStop` status fact is what distinguishes it from a working lane, and a reader of the lane record alone must know that.
- One invocation can run up to six sessions at the defaults, the first, up to three stall restarts and two re-admissions, so any cost or timeout estimate that assumed TDR-0052's four is now low.
- Two counters must be read together to reconstruct an invocation: `restartsConsumed` for liveness recoveries, `readmissionCount` for host-condition retries.

### Unresolved Questions

- [ ] What prompt does the re-admitted session receive, and does it re-run the gate battery? (owner: `@contract-author`, RFIND-05; under C-1 a run that records no failed outcome ends the invocation as non-environmental and spends no second re-admission)
- [ ] How far does the classification signal reach: 15 timed-out against 7 failed outcomes on 2026-12-17 and 0 against 8 on 2026-12-18 mean a load-induced `aggregate-check-failed` waits for a prompt. (owner: `@contract-author`, RFIND-03)
- [ ] Which observable proves "no change to when a blocker is published for a non-environmental cause", or is the clause dropped? (owner: `@contract-author`, RFIND-07)
- [ ] Do the owner's retrospective causes, answered-condition and battery-slot waits with a slot wait not spending the two, land as a follow-up change, and is a ticket filed? (owner: `@pm`, OQ-01 and RFIND-09)
- [ ] Do the defaults of threshold 4 and cool-down 300000 ms, absolute 1-minute load average, match a 16-thread host that read 8.10 at review time? (owner: Juliusz Ćwiąkalski, OQ-02 and OQ-03; both are declared keys and need no code change)

## Implementation Plan

1. **The run path.** Capture a gate-stop reference instant from the injected clock before every harness call, spawn or resume, beside the ladder's resume-only capture. After a completed session's observed run end and before classification, read the gate-stop fact; on a failed outcome recorded after the iteration's gate-stop reference instant at the `gates` state classify the cause and append the active stop record; on an environmental cause wait on the injected cadence, renewing the lease as the other in-invocation waits do, and re-admit under D-1; at the bound publish one blocker and end with the delivered classification; on a non-environmental cause end as delivered.
2. **The accounting.** Carry `readmissionCount` on the stop record and on each later record of the invocation; add no ordinal, no economics record and no restart reason; pin the closed vocabularies and the `lane.restart-budget` default by set equality so the accounting cannot drift.
3. **The contract revision, first.** Before the coder phase, the contract revision of D-6: the citing DEC-, the reference-instant negative, the stop record's state, the proof obligations for C-3 to C-5, the command for the three suites, the two pages in `goal.docs` and AC-06, and the declared paths for this record and its index row.
4. **Conformance.** Keep TC-LOOP-004's four rows, the restart-budget and the token-closure cases unchanged; add the environmental rows the revised contract names, including zero `economics.restart` and an unchanged `restartsConsumed` across a re-admission, the record counts, and a stall inside a re-admitted iteration that consumes one ordinal.
5. **Documentation.** Apply the scoped qualifier of D-5 to the pages, the three suites' restatements and the code comments, and cite this record from each.
6. **Rollout and guardrails.** Release with the build as the ticket states: additive fields, no migration, the way back is the previous build, which restores the unqualified rule and the two write points; the tokens spent are not recovered and bound nothing structural.

## Communication Plan

- **Operators who read `restarts` and the lane record:** a re-admission appears as `readmissionCount` and never as a restart; a lane waiting on its eligible-at condition reads `active` and shows a `gateStop` status fact with its cause and condition. Channel: the dispatch-engine page and the economics page. Timing: at rollout.
- **The supervisor and daemon restart producers and cross-invocation admission:** nothing changes for them, because no re-admission appends `economics.restart`. Channel: the economics page's restart paragraph. Timing: at rollout.
- **The authors of GH-582 and GH-557:** the boundaries the ticket keeps apart, a concurrency cap and a command pause versus a host-condition re-admission. Channel: this record's Related changes and the ticket. Timing: pre-rollout.
- **Readers of TDR-0052, TDR-0049 and TDR-0088:** all three stay Proposed and unedited; C-1 and DC-2 read with this record's exception, C-8 and DC-8 with its "one iteration" reading, and TDR-0049 DC-2 with its one further active append. Channel: this record and its index paragraph. Timing: when this record lands.

## Verification Criteria

- Environmental gate stop, condition not holding: zero resumes, zero blocker questions, zero `economics.restart`, `restarts` and `restartsConsumed` unchanged.
- Environmental gate stop, condition holding: one resume, `readmissionCount` one, zero `economics.restart`, `restartsConsumed` unchanged, no attempt record for the stop, one `active` stop record and no `terminal` record.
- Second environmental gate stop, condition holding: one resume, `readmissionCount` two. Third: exactly one `blocker.question`, zero resumes, one attempt record, one terminal lane record.
- A re-admitted run that records no failed outcome after its gate-stop reference instant: not an environmental gate stop, no second re-admission, the delivered classification.
- A fresh-spawn iteration's first gate stop selects only an outcome recorded after its own gate-stop reference instant; a composition that supplies no instant selects none; the fresh-spawn ladder path is as delivered (TDR-0088 C-5).
- Non-environmental gate stop: no eligible-at condition recorded, no re-admission, the delivered classification; TC-LOOP-004's four outcomes at two persisted counts keep one iteration, no restart, no terminate; the restart-budget and token-closure cases keep theirs.
- A corroborated stall inside a re-admitted iteration: one ordinal, one `economics.restart` with reason `watchdog.liveness-stalled`, `readmissionCount` unchanged; a stall in an invocation admitted at or above the restart bound still produces `max-restarts`.
- `ECONOMICS_RESTART_REASONS` equals its two delivered values; `lane.restart-budget` resolves to 3; `.jaiship/config.yaml` is byte-identical.
- Metric: lane-hours waited at the gates state for a prompt resume after an environmental gate stop. Target: a sustained fall from the ticket's 24.3 h over six stops in one 24-hour window, once the change is released. Window: the first two weeks after merge, read from the lane records.
- Guardrail: re-admissions whose re-admitted run fails for the same load or for a non-environmental reason, and blockers published at the bound. Target: reported, not gated, at the first retrospective; a rising rate reopens the signal or the cool-down arm under the revisit triggers.

## Confidence Rating

**Medium.** The rule, its bound and its accounting rest on facts read directly in this repository: the amended clauses and their `Negotiable: no`, the threefold definition of a restart, the C-8 restatement, the two-value reason vocabulary, TDR-0049's two write points, the current-truth restatements, the delivered line between a resume and a restart, and the recorded outcome a timed-out battery leaves. The owner's mandate is on the ticket, and an independent challenge returned REWORK on the first draft; its findings were accepted and closed, and it confirmed the accounting and the form. The record's verification is not yet backed by a proof: the contract revision owes the obligations of D-6, and until they land the accounting is attested by analysis and code review. The residual uncertainty is external and disclosed: the lane-hour waits are the owner's measurement, the classification signal's reach is unmeasured, the cool-down arm resumes without a changed host, and no re-admission has run on a live host.

## References

- Change: GH-596, contract revision 2 `doc/changes/2026-12/2026-12-20--GH-596--environmental-gate-stop-readmission/chg-GH-596-contract.yaml` (DEC-01, DEC-03, AC-01 to AC-06, NG-06, NG-07, OQ-01 to OQ-03, PROOF-01 to PROOF-15, `work.commands`); its Definition of Ready round 1, `readiness-review/readiness-iter-1.md` and `readiness-review/findings-iter-1.yaml` (RFIND-01, material; RFIND-03 to RFIND-09, useful).
- Amended records: [TDR-0052](TDR-0052-in-process-bounded-restart-loop.md), C-1 and DC-2 with the restatements named in D-2 and D-4, and its revisit triggers at lines 52 and 54; [TDR-0049](TDR-0049-dispatch-owned-durable-lane-record.md) DC-2, amended in scope in D-3.
- Prior amendment: [TDR-0088](TDR-0088-stall-ladder-resumed-iteration-amends-tdr-0051-tdr-0052.md), D6 and D7.
- The record form: [ODR-0004](ODR-0004-flat-record-set-rename-projects-to-repos.md) DC-5; [ODR-0007](ODR-0007-mechanical-rename-product-vocabulary.md) §Scoped Supersession.
- Related records: [TDR-0053](TDR-0053-total-derivation-ladder-and-corroboration.md) (the derivation ladder); [TDR-0005](TDR-0005-delivery-result-enum-and-cli-exit-taxonomy.md) (the tokens); [TDR-0094](TDR-0094-gate-outcome-reuse-and-ci-run-dedupe.md) (the recorded gate outcome's identity and green-only reuse); [TDR-0096](TDR-0096-load-robust-performance-gates.md) (load-robust gates, which shrink the class this record re-admits).
- Specs, pages and suites: `doc/spec/features/feature-dispatch-engine.md` (steps 6, 7, 9, 10, the stall ladder and the admitted-iteration sentence); `doc/spec/features/feature-session-lifecycle-economics.md`; `doc/spec/features/feature-verify-gates.md`; `doc/quality/test-specs/test-spec-dispatch-engine.md`; `doc/guides/change-lifecycle.md`; `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts`; `tests/behaviour/dispatch-restart-budget.test.ts`; `tests/behaviour/dispatch-token-closure.test.ts`.
- Contracts and code (read 2026-12-20): `packages/core/src/app/dispatch.ts`; `packages/core/src/contracts/dispatch.ts`; `packages/core/src/contracts/economics.ts`; `packages/cli/src/commands/verify-gates.ts`; `doc/changes/**/events.jsonl`, gate set `delivery.quality-gates.v1*`.
- The independent challenge: `@decision-critic`, 2026-12-20, REWORK with CR-1 to CR-9, answered under Adversarial challenge.
