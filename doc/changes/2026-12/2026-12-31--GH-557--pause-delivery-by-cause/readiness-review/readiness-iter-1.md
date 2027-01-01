# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-557
Date: 2026-12-31
Pause Required: no

## Reproduction (before judging)

Read the bundle at contract revision 2 (sha256:f675e767…, shape=phased, flags
contract/thin-coverage/data/irreversible). The tracker read was not supplied
(bundle `missing: ticket`); the CEO-carried ticket brief in the invocation is the
ticket source and was cross-checked against `chg-GH-557-pm-notes.yaml` (intake
note quotes the same five scope items and non-goals). Facts reproduced on the
base tree (worktree at d80b8f282, change-artifact commit only; source at
main-tools tip e3be32e71):

- VFACT-01 confirmed: `cause: "peak-window"` literal at
  packages/core/src/contracts/dispatch-operator.ts:358 and
  packages/core/src/contracts/dispatch.ts:495.
- VFACT-02 confirmed: typed `input.value.rejected` refusal wiring in
  packages/cli/src/commands/dispatch.ts; stop grammar wired to the literal cause.
- VFACT-04 confirmed: `CAPSULE_SCHEMA_ID = "delivery.capsule.event.v5"`,
  17 event kinds, 8 writers (capsule.ts:11,69,94).
- VFACT-06 confirmed: 8-member `QUEUE_PARK_CAUSES`, cause–condition pairs at
  queue.ts:190,226; no `maintenance`.
- VFACT-07 confirmed: feature-peak-pausing.md:111 — the hold outranks the
  window, window-end resume refuses `queue.precondition.unmet` reason
  `owner-hold`, no synthetic owner-hold park record.
- VFACT-09 confirmed in substance (no wait/pause/park member in
  packages/core/src/contracts/metrics.ts — 0 matches) but its framing is false;
  see RFIND-01.
- VFACT-10 confirmed: operator guide carries exactly sections 1–7, no
  "Pausing delivery" section.
- VFACT-11 confirmed: feature-peak-pausing.md:36 ends "…and `dispatch stop`
  stays `peak-window`-only"; feature-event-taxonomy.md:183–185 "admits the
  `peak-window` cause only".
- VFACT-12 confirmed by running the cited command: bun test over the 12 named
  files → 90 pass, 0 fail (1.29 s).
- All cited plan code-area paths exist on the base tree (dispatch-stop.ts,
  dispatch.ts app+cli, dispatch-peak-pause.ts, daemon-peak-pause.ts,
  daemon-reconcile.ts, capsule.ts contracts+domain, change-brief.ts,
  queue-lanes.ts, metrics.ts contracts+domain, status.ts, owner-gate-sla.ts,
  and all cited test files).
- `jaiship plan validate GH-557` → verdict=valid,
  artifact=yaml:chg-GH-557-contract.yaml, tier=full, readyForDevelopment=true.
- Not established: a live tracker read of issue GH-557 (tracker read not
  supplied); treated per discovery rules as a gap covered by the carried brief,
  not assumed.

## Facet Summary

- spec_completeness: PASS — all five ticket scope items map to AC-01/02, AC-03,
  AC-06/07, AC-04/05, AC-08/09; non-goals map to NG-01–NG-03; docs item maps to
  AC-11/PH-06. (The GH-368 item is covered but on a false premise — charged to
  cross_artifact_consistency.)
- ac_quality: PASS — 13 criteria, example/property typed, testable, largely
  non-overlapping (AC-02 owner-hold e2e vs AC-06 episode-frame property is a
  deliberate specific-vs-general pair).
- plan_coverage: PASS — PH-01→AC-12, PH-02→AC-01, PH-03→AC-02/03/06,
  PH-04→AC-04/05/06, PH-05→AC-07/08/09, PH-06→AC-11, PH-07→all + AC-13;
  plan validate names the contract projection and reads readyForDevelopment.
- test_traceability: PASS — PROOF-01..13 cover AC-01..13 one-to-one; TC-01..18
  exist with paths; expectedOnBase flags correct (new behavior red, delivered
  suites green, PROOF-13 green via gates-state record per the GH-532 precedent).
- cross_artifact_consistency: **FAIL** — RFIND-01 (material): VFACT-09/DEC-05
  rest on the false premise that the metrics report is the delivered GH-368
  export answer. RFIND-02 (useful): GH-475 missing from the landed-dependency
  protection list.
- decision_capture: PASS — DEC-01..07 in the contract; OQ-01/02 carry defaults;
  irreversible discharged via the changeset rollback body (AC-13/PH-07-S01);
  no system-level record required beyond the contract.
- system_spec_consistency: PASS — VFACT-11 contradictions are declared and
  reconciled by PH-06; owner-hold precedence, taxonomy "delivered park causes
  emit nothing" (NG-05), and release-grammar refusal of `maintenance` all read
  consistently against current spec truth.
- plan_doc_update_coverage: PASS — goal.docs + PH-06 name the operator guide
  and nine spec pages plus doc-conformance and the doc distribution guard.
- plan_code_area_coverage: PASS — per-phase paths declared; every cited path
  exists on the base tree (verified).
- dod_defined: PASS — criteria + proofs with requiredForMerge define a testable
  DoD; no delivery without them.

## Findings

1. [material|major] cross_artifact_consistency — contract#VFACT-09, DEC-05, goal statement
   Gap: VFACT-09 and DEC-05 state the metrics statistics report is "the
   delivered GH-368 history-and-statistics export answer". Reproduction shows
   GH-368 is undelivered: doc/planning/oss-tooling/delivery-master-plan.md §6.6
   pool lists "GH-368 Delivery history and statistics export | M4";
   milestones/m4/schedule.md:30 queues it ("S6 History export | GH-368 | after
   S5") and :65 orders it after GH-367; `git log --all --grep=GH-368` is empty;
   no history/export spec page exists; feature-metrics.md related_changes
   excludes GH-368. OQ-01 ("a dedicated delivery-history export artifact
   beyond the metrics statistics report") contradicts DEC-05's premise inside
   the same contract. The premise is load-bearing: DEC-05 cites it as the
   justification for "answers the ticket's accounting item without a new
   surface", and the goal calls the wait entry "the GH-368 … export answer".
   Evidence: the reads and greps listed above (all run this round).
   Suggested remediation target: contract
   Suggested fix: restate VFACT-09, DEC-05's why and the goal phrase to the true
   premise — GH-368 is an open M4 pool ticket (master plan §6.6; M4-S6 after
   GH-367); the metrics report is today's only statistics surface and carries
   the measurement-baseline cost record; the additive wait entry projected from
   the durable park records is the carrier a later GH-368 export reads, per
   OQ-01's default. The decision's choice (additive metrics wait entry, no new
   surface this change) can stand unchanged.
   → RFIND-01 (commit 310a2c3aa)

2. [useful|minor] cross_artifact_consistency — contract#AC-10, PROOF-10
   Gap: the ticket names six landed dependencies (GH-545, GH-413, GH-475,
   GH-417, GH-542, GH-421) whose shared stop-path behavior must stay unchanged;
   AC-10/PROOF-10 name GH-413/GH-545/GH-417/GH-421 + quota/balance and NG-01
   covers GH-417/GH-542/GH-421, but GH-475 (stop-surface mounting, ref→repository
   resolution, refusal arms) is named nowhere. TC-14 (cmd-stop-refusal, cited in
   PH-02/PH-07) pins the refusal arms and the PH-07-S03 aggregate runs GH-475's
   own suites, so nothing is unproven — the gap is traceability of the named
   dependency.
   Suggested remediation target: contract
   Suggested fix: name GH-475 in AC-10/PROOF-10 (its delivered behavior is
   already exercised by TC-14 and the aggregate battery).
   → RFIND-02 (non-material reason recorded; commit 310a2c3aa)

## Deduplication

`jaiship review finding list GH-557` before the round: 0 findings; no prior
readiness-review records exist under the change folder. Both findings above are
new; none repeated.

## Decision routing

No surfaced decision requires human input; OQ-01/OQ-02 carry recorded defaults
and stay open questions in the contract. No pause flag.

## Round disposition

One material finding (RFIND-01) → verdict FAIL. @pm reopens `contract` with
`jaiship workflow reopen GH-557 contract --reason RFIND-01`; RFIND-02 can be
settled in the same contract pass. A further pre-code round is earned by this
round's material finding and must be requested with `jaiship review rounds
allowed GH-557 --reader pre-code-reader --round 2` before it starts.
