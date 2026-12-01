# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-422
Date: 2026-12-01
Pause Required: yes (one owner question, scoped to B-1 only; every other finding is author-fixable)

Artifacts reviewed: spec v1.1, test plan v1.2 (32 cases), plan v1.2 (9 phases), pm-notes (notes R1–R5; `decisions: []`), TDR-0081 (untracked, Proposed), ticket `juliusz-cwiakalski/agentic-delivery-os#422` body and comments, delivery master plan B6/A7. No prior readiness record existed.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL (minor)
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: FAIL

## What was verified in the checkout (branch point)
Match: `production.ts:1929` argv, `:1825-1898` per-spawn binding, `:5001` `harnessAgent: () => "pm"`, `:3765-3774` record, `:1660-1673` `PROFILE_SUMMARY_MAX_CHARS = 64` + `boundedSummaryValue` (defined only in `packages/cli`); `defaults.ts:70-75`, `:79`; `harness-spawn-env.ts:77`; `profile-env-record.ts:258-269`, `:273-293`, `:279`; `profile.ts:143-150`; `validate.ts:874-876`, `:883-885` (plus `PROFILE_NAME_MAX_LENGTH = 64` on seat and profile names, no charset rule); `branding/index.ts:126`; `legacy/index.ts:73,108`; `resolver.ts:239-246`; `harness.ts:131-141`; `catalog.ts:425-434`, `:465-468`, `:637-648`; `dispatch.ts:938-1022` admission order; `commit.ts:374-386` + `commit-staging.ts:58-68` (untracked file staged inside a `--phase` scope, tracked index always staged: the phase-2 single commit is possible); `plan-diff.ts:61-72`; `.opencode/opencode.jsonc:3,15,24-25`; `AGENTS.md:169`; `feature-harness-adapters.md:458-465`; `feature-provider-profiles.md:96`; `TDR-0040:122,135`; `00-index.md:111` and prose tail `:246`; `provider-policy-adoption.test.ts:872-878`; `dispatch-contract.test.ts:96-120`; `dispatch-parity-lane-resume.test.ts:32-49`; `contract-baseline.ts:48-65`; `operator-contract-invariance.test.ts:29`; `state-additivity-baseline.json:87-93`; `ci-checks.test.ts:705`; `ci.yml:236-282`; `decision-record.test.ts:197-233`; `.jaiship/config.yaml` (25 seats × 2 profiles, no `agentOverrides`, `pm` = `zai-coding-plan/glm-5.3-flash`); `.opencode/agent/` = 25; `user-validation` → exit 1; every delivered path and symbol named by a verify line or a case exists; the `lanes` goldens carry no `providerProfile`.
Contradicted: `telemetry-opencode.ts` (`SESSION_COLUMNS` selects `cost` and every `tokens_*` column and the extractor reads `message` rows) against A-7/F-5; `.dependency-cruiser.cjs:20-21` (core may not import cli) against the phase-5 builder home; `provider-migrate-table.ts:60` (`^OC_ADOS_AGENT_…_MODEL$` is the real older seat family) against the spec's definition of "legacy".
Not verified: whether a resume after a standing park consumes `lane.restart-budget` (m-6); whether `plan diff` findings are fatal (the plan treats `undeclared-missing` as an observation; `plan validate` and `lint plan` are the PM's report, not mine).

## Findings

### Blocking

1. [critical] cross_artifact_consistency / ac_quality / dod_defined — spec §17.5 AC-F5-4, §11 RSK-8, §17.8 DoD bullet 4; plan phase 8 exit criteria; test plan TC-SEATB-EVID-002 (fixture, steps 1 and 4, oracle, notes); pm-notes R1; ticket AC 5
   Gap: The ticket's manual criterion is "one lane's store pivot **matches** the nominated profile seat for seat". R1 makes the pre-merge evidence a live projection over a **pre-change** lane, which ran without the binding; on this host it will read `diverged` (the ticket's own Observed section) or, under the interim shell mapping, a match the shell produced — either way it cannot demonstrate that *this change* binds a lane. The plan's phase 8 exit criterion ("each model equals the nominated profile's, **or** the line carries a `diverged` or `unbound` verdict") and EVID-002's oracle accept any outcome, so phase 8 cannot fail on the criterion's substance and dod_check can pass with ticket AC 5 unmet. The spec disagrees with itself: AC-F5-4 says "matches", the §17.8 bullet and RSK-8 do not, and RSK-8 plus EVID-002's fixture/notes still offer "the first post-merge lane" as an evidence form — the exact form the plan's own escalation trigger refuses. R1 is an autonomous acceptance change to an owner-written criterion.
   Suggested remediation target phase: specification (then test_planning, then delivery_planning)
   Suggested fix: Owner question first (decision-first, one decision): "AC 5 cannot be evidenced before merge: no lane can run under the change pre-merge (single-flight on GH-422's own ref; the installed binary is `main-tools`). Proposal: the PR records the pre-change lane read as detector evidence; the ticket's 'matches' check is the first post-merge lane, recorded back on the ticket; the DoD states that AC-F5-4's match is a post-merge obligation." Then make AC-F5-4, RSK-8, §17.8, EVID-002 and phase 8 say exactly that, in one voice, with the post-merge re-check named as the criterion and the pre-merge read as partial evidence; drop the two-form hedge everywhere; record the ruling on the ticket.

2. [critical] system_spec_consistency / plan_coverage / plan_code_area_coverage — spec §12 A-7, §5.1 F-5 (last sentence), §9 NFR-5, §20; plan phase 6 ("identity columns only; no new reader, no second SQL projection") and its escalation trigger ("reads a column other than the identity columns … reads a cost, token … value … no new store reader"); test plan TC-SEATB-PIVOT-006 step 4, TC-SEATB-BOUND-001 step 4; TDR-0081 C-4, C-5
   Gap: The delivered extractor (`packages/adapters/src/harness/telemetry-opencode.ts:255-268`) selects `cost, tokens_input, tokens_output, tokens_reasoning, tokens_cache_read, tokens_cache_write` and reads `message`/`session_message` content rows to derive its `(session, agent, model)` groups. "Identity columns only, never read, no new reader, no second SQL projection" is therefore not achievable by reusing it, and no phase declares the adapter file. The natural implementation either trips the plan's own stop trigger or silently weakens "never read" to "read then dropped", and PIVOT-006 step 4's oracle ("the reader's projection key set is exactly the identity columns") is false for the delivered reader.
   Suggested remediation target phase: specification (then delivery_planning, test_planning)
   Suggested fix: Choose one and say it everywhere. (a) Preferred: declare `packages/adapters/src/harness/telemetry-opencode.ts` in phase 6 for an additive identity-only projection (`id, parent_id, agent, model` on the session table, no message read), reword A-7 to "no second reader beyond the declared identity projection", and keep the trigger. (b) Alternative: reuse the delivered extractor and restate F-5/NFR-5/§20/DEC-12/TDR-0081 C-5 as "never stored, named, compared or rendered" (dropping "never read"), and rewrite PIVOT-006 step 4 accordingly. Either way reconcile TDR-0081 in phase 2.

3. [critical] plan_code_area_coverage / plan_coverage — plan phase 5 ("The grammar builder is a new module under the declared glob, beside the production binding of the nomination port in `packages/cli/src/production.ts`") and its scope (only `packages/core/src/*/seat-binding*.ts`); test plan §3.5 SPECNUM-TP, TC-SEATB-ADMIT-001 step 4
   Gap: `PROFILE_SUMMARY_MAX_CHARS` and `boundedSummaryValue` exist only in `packages/cli/src/production.ts:1660-1673`, and `.dependency-cruiser.cjs:20-21` forbids `packages/core` → `packages/cli`. A builder in the declared core glob cannot "read the constant and never transcribe"; a builder in cli has no declared path (`outside-declared`); a transcription violates the test plan. The refusal's summary home is unexecutable as written.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Declare the builder's home explicitly: either `packages/cli/src/**/seat-binding*.ts` (or a named module) in phase 5, living beside the nomination binding at `production.ts:1717-1724` (which already composes "agent … has no seat in profile …"), or inline in `production.ts`; or move the rule to core and re-export, updating the test plan's citation and the ports inventory delta. State which.

### Major

4. [major] spec_completeness / risk honesty — spec §8.3 DM-10, §5.1 F-1/F-4, §18 "Adoption", §22 "Adopter surface"; TDR-0081 Communication Plan and Negative Outcomes; test plan TC-SEATB-BIND-003 step 6 (constructs the case, no admission case covers it)
   Gap: The roster is the union of the configuration's own seats and override keys, so a configuration in which **every** profile omits an agent yields a roster without it, the gate reads N−1/N−1 and admits, and the harness defaults that agent. The refusal is unreachable in exactly the case the ticket's behaviour 2 names; only `unbound` detection remains. The spec's "its lanes refuse rather than silently defaulting" overclaims for adopters. Reachability for the two-or-more-seat partial profile was verified (`validate.ts` has no per-agent rule).
   Suggested remediation target phase: specification (then test_planning)
   Suggested fix: Either widen the roster source to include the harness agent definitions present in the checkout (still pure and deterministic) so an agent file with no seat anywhere is refused, or state the residual plainly in F-4/RSK-10/§18/§22 and TDR-0081; add an admission case asserting the chosen behaviour for "every profile omits the agent".

5. [major] ac_quality / test_traceability — spec §8.3 DM-1, §23 "Legacy variable family", §17.2 AC-F2-1; test plan TC-SEATB-CONF-001 step 5, TC-SEATB-CONF-002 hostile set, TC-SEATB-INV-001 mutant m2, Appendix C
   Gap: The ticket forbids fallback "to an older variable". The delivered older seat family is `OC_ADOS_AGENT_<TOKEN>_MODEL` (`packages/adapters/src/legacy/provider-migrate-table.ts:60`; the delivered env-record golden). The artifacts define "legacy" as bare `ADOS_*`, which the compatibility surface maps only for catalog configuration names (`legacy/index.ts:90-97`), and the hostile fixture plants no old-brand per-agent names; m2 is a paste nobody would make.
   Suggested remediation target phase: specification (then test_planning)
   Suggested fix: Define the legacy seat family as the pre-rename brand prefix inside the `OC_<PREFIX>_AGENT_<TOKEN>_MODEL` grammar (today `OC_ADOS_AGENT_*_MODEL`) plus bare `ADOS_*`; make the invariant's `legacy-variable-name` class match both; set m2 to `{env:OC_ADOS_AGENT_CODER_MODEL}`; add the 25 old-brand names to the hostile parent and to Appendix C.

6. [major] plan_coverage / risk honesty — spec §11 RSK-2, §15 DEC-10, §12 A-1; plan phase 1 ("The substitution of the agent definition's `model` field is itself unprobed"); TDR-0081 C-7, DC-8
   Gap: On a FAIL verdict the plan commits the alternate carrier with no probe of that surface, so the FAIL branch ships the same unprobed assumption RSK-2 claims is settled. A precedence FAIL (project loses to user-global) is not remedied by moving to agent definitions, yet both FAIL conditions take the same branch.
   Suggested remediation target phase: delivery_planning (and DEC-10's wording in specification)
   Suggested fix: Split the FAIL handling: substitution-FAIL → a second bounded delivery-time probe of the agent-definition surface recorded in the same evidence file before phase 3 edits; precedence-FAIL → stop and report (prevention fails on every machine with a global profile; RSK-1 becomes the operating mode). State the residual if the second probe is declined.

7. [major] test_traceability — test plan TC-SEATB-ADMIT-001 step 4 and its negative control; §3.5 SPECNUM-TP; TC-SEATB-PIVOT-006 precondition
   Gap: `parseSeat` and `parseProfile` refuse names over `PROFILE_NAME_MAX_LENGTH = 64` at load, so a 65-character seat name never reaches admission and the arm "feeding a 65-character seat name … through a temp document" is unconstructible as stated (there is no charset rule, so the newline/tab single-line arm *is* reachable). SPECNUM-TP calls the 64-entry verification bound a "delivered constant"; it is new with EVT-1 and is spec-declared like the 3 and the 32.
   Suggested remediation target phase: test_planning
   Suggested fix: Drive the 64-character arm directly on the builder (and assert the parser's own refusal of a 65-character name as a discrimination); classify the 64-entry bound as spec-declared.

8. [major] cross_artifact_consistency — plan phase 2 body and exit criterion ("re-checked to name TEST PLAN v1.2"), header ("Four PM rulings bind this revision"), finding I-11; test plan front matter (`implementation_plan … not yet authored`); pm-notes R5 ("raised by plan amendment A5" vs the plan's A4/I-11)
   Gap: R5's "current at the commit" rule is applied to the plan version only; the test-plan version is hardcoded to v1.2. This gate reopens the test plan, so phase 2's instruction and exit criterion are stale on arrival and its own escalation trigger ("citations name a plan or test-plan version other than the landed ones") would fire on the plan's instruction.
   Suggested remediation target phase: delivery_planning (and test_planning front matter)
   Suggested fix: Apply "current at the commit" to both versions in phase 2's instruction, exit criteria and trigger; list R1–R5 in the header fence; fix the front matter and the A4/A5 attribution.

### Minor

9. [minor] cross_artifact_consistency — test plan TC-SEATB-INV-003 step 6 and §7 row (`pnpm check` inside an automated `checks` case owned by phase 3) vs the plan's fence and stop trigger; TC-SEATB-INV-001 step 4 ("elapsed time within the battery's declared budget") vs the test plan's own "no wall-clock assertions" rule. Fix: label step 6 as the lifecycle `quality_gates` execution; drop the elapsed-time assertion. Target: test_planning.
10. [minor] decision_capture — pm-notes `decisions: []` while R1–R5 exist only as `notes:`; plan finding I-5 (the changeset, required by `changeset-additivity` "at least one addition over the pin") is routed to the PM with no recorded ruling; TDR-0081's unresolved question on the copilot template is `@pm`-owned and untouched by phase 2. Fix: record the I-5 ruling and close the copilot question as "deferred by NG-11" in phase 2. Target: specification (pm-notes) and delivery_planning.
11. [minor] ac_quality — test plan TC-SEATB-VIEW-003 step 3 ("a lane whose record carries a 40-entry `seats[]`") contradicts DM-4's 32-entry record bound. Fix: fixture is a record with 32 entries plus `truncation {kept: 32, omitted: 8}`. Target: test_planning.
12. [minor] spec_completeness — spec §11, §22; TDR-0081 Rollback stop-condition. A non-roster agent (a harness built-in or a globally installed definition such as `architect`/`general`/`explore`, present on this host) invoked by a lane resolves from the machine; `unbound` detects it but no RSK row names it and the stop-condition excludes it. Fix: add the row and the operator sentence. Target: specification.
13. [minor] plan_coverage — spec NG-2 names "the `pm`/`coder`/`reviewer`/contract-author prompts"; the FAIL branch edits those agent files' frontmatter `model`. Fix: state in phase 3 that prompt bodies stay byte-identical and this is not an NG-2 edit. Target: delivery_planning.
14. [minor] spec_completeness — spec §9 NFR-4, §22, TDR-0081 C-5. The lane-level figure assumes every later acquisition consumes restart budget; a resume after a standing park is a qualifying moment that is not a restart (unverified beyond `restartsConsumed: restarts - persistedRestarts`). Fix: state the bound per invocation or bound resumes too. Target: specification.
15. [minor] ac_quality — spec §8.3 DM-5, §8.5. Under `agentOverrides` the standalone `provider profile resolve --for-spawn` emits the seat-keyed value while the lane's record carries the agent-keyed value for the same variable name. Latent today (no overrides committed). Fix: state the operator caveat as a phase-7 doc input. Target: specification.
16. [nit] test plan TC-SEATB-ADMIT-001/002 name `parseProfile` (internal); the delivered export is `parseProfileConfiguration` (`validate.ts:1121`). Target: test_planning.

## Facets that passed
- Ticket behaviours 1–4 and ACs 1–4: each owned by a named F-item, AC and case, with defect-present negative controls on all 32 cases; the two `manual` cases are justified (no harness session, no lane in CI) and their output is machine-scanned (VIEW-004, five-class non-vacuity).
- The refusal's given is reachable through a validated two-or-more-seat partial profile (verified in `validate.ts`); `targetSeatName` stays delivered and pinned (`provider-policy-adoption.test.ts:872-878`).
- Probe → record → carrier ordering is consistent across spec §18, TDR-0081 C-7/DC-8 and plan phases 1–3; the 32-case ownership map is complete (1+8+5+3+8+6+1) and every AC has exactly one completing phase.
- No phase runs `pnpm check`; no phase edits the lifecycle core; phases 1–8 each carry verify lines and exit criteria; phase 9 is declaration-only (GH-412 precedent); phase 2's one-commit landing of the untracked record plus the tracked index is possible under the commit primitive.
- RSK-1 is stated as a permanent residual and the pivot is a requirement (G-5, F-5, TDR-0081 DC-6), not a diagnostic.

## Residuals that will remain after remediation (for the human reviewer)
- A machine-wide or managed harness configuration can still outrank the repository's; the pivot detects, it does not prevent.
- The committed block's substitution on the primary surface rests on one manual probe; the alternate carrier is unprobed unless M-6 is applied.
- Ticket AC 5 ("matches seat for seat") cannot be shown before merge; it is a post-merge obligation however B-1 is resolved.
- Twenty-five roster seats are bound; agents outside the roster are detected, never prevented.

## Next remediation targets
1. Owner decision on B-1 (pause). 2. `specification`: B-2, B-1, M-4, M-5, m-12, m-14, m-15, m-10 (pm-notes). 3. `test_planning`: B-1, B-2, M-4, M-5, M-7, m-9, m-11, m-16, front matter. 4. `delivery_planning`: B-2, B-3, M-6, M-8, m-13, m-10.
