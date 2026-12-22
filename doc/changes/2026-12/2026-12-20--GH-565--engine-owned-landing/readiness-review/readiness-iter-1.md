# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-565
Date: 2026-12-20
Pause Required: no

Reader: pre-code-reader (round 1)
Contract revision: 2 (`chg-GH-565-contract.yaml`)
Bundle: `jaiship context bundle GH-565 --for pre-code-reader --ref GH-565` revision 2, bundle `sha256:b10685a03c9220aba10fd699992fbd35313b583fdb49c325da760b11d4a42ca8`, shape `phased`, flags `thin-coverage, contract, data, protected-path, irreversible`, state `pre_code_read`. Sections read through `context get`: ticket, goal, facts, criteria, decisions, proofs, work, flags. The bundle reported `ticket` missing when `GITHUB_TOKEN` was empty; with `GITHUB_TOKEN="$(gh auth token)"` it reported `missing: none`. Ticket was read directly from GitHub Issues.
Round authorization: `jaiship review rounds allowed GH-565 --reader pre-code-reader --round 1` -> `allowed=yes material_findings=0 large=yes ceiling=3 escalation=no` (round 1 runs for every flagged or phased change).
Contract signals: `jaiship plan validate GH-565` -> `verdict=valid artifact=yaml:chg-GH-565-contract.yaml tier=full readyForDevelopment=true`; `jaiship lint change GH-565` pass; preflight recorded 8/8 0 misses.

## Reproduction and verification

- **Ticket read (`gh issue view 565`):** OPEN, title "Landing owned by the engine: land on a green verdict, wake the CEO for an open gate", labels `change`, `priority:medium`, milestone `M6: Efficient change delivery` (#7), created 2026-12-16T03:51:54Z, no comments. Five scope items, five done-when items, non-goals: waiving a gate by policy, closeout, re-sync of open lanes (#541); order after #541 and wake uses #562's wake mechanism.
- **Dependencies (`gh issue view` / `gh pr view`):** #541 CLOSED, PR #590 MERGED 2026-12-19T04:45:52Z; #568 CLOSED, PR #598 MERGED 2026-12-19T13:36:08Z; #562 (state-driven roles, engine starts/resumes role session) OPEN with no PR; #573 (landing discovery, batch CI/up-to-date constraint) OPEN. Ticket's "after #541" is met; #562 is not delivered.
- **Facts VFACT-01..12 read on the base:** all twelve hold with the qualifications below.
  - VFACT-01: `MergeDryRunReport` has `result: "verified"`, changeRef, headSha, gates, gatesOmitted, authorizations, optional requiredChecks/resolution/replayed/requestIdentity (`packages/core/src/contracts/merge.ts:494-521`); `runDryRun` appends a gate-verification record and never lands (`merge-transaction.ts:2530-2745`); it can return a refusal before the append (resolution/work-item/check-run/workflow failures).
  - VFACT-02: `PRODUCTION_CATALOG` has no `landing` branch; `CONTRACT_BASELINE.configurationKeyCount` is 138 (`tests/fixtures/dispatch/operator/contract-baseline.ts:179`); `PRODUCTION_DEFAULTS` merge has `gate-freshness` and `held-landing-budget`, no landing object.
  - VFACT-03: held-landing spec and contracts state `q-held-<changeRef>-<headSha12>` owner question at `merge.held-landing-budget` (1800 s default), owner-audience question channel (`feature-verify-gates.md:256-283`).
  - VFACT-04: `STATE_CHANGE_SHARD_KINDS` length 15 and `STATE_ROUTED_KIND_COUNT` 63 (computed read `bun -e` => `63 15`; tests pin 63/15 at `tests/structure/state-shard-routing.test.ts:193,408-410`).
  - VFACT-05: `MergeTransactionRecord` fields verified (`merge.ts:401-418`); no landing class/verdict field.
  - VFACT-06: blocker caps 120/60, audiences owner|coordinator, `decision-needed` choice type (`blockers.ts:25,40,47,102,106`); owner question surfaces verified in `feature-blockers.md:158-166,243-255` and `feature-verify-gates.md:277-283`.
  - VFACT-07: settled finding statuses closed/withdrawn/accepted (`change-brief.ts:189,333-364`); `ownerAddOnsOf` owner-signable flags `irreversible` sign-off and `protected-path` owner gate (`change-brief.ts:403-434,471-508`); owner-attention labels `hand-back`, `human-input-needed` (`status.ts:418`); open-items store owner gate rules (`feature-open-items-store.md:51-55`).
  - VFACT-08: `RetroReportData` has optional `heldLandings`/`heldLandingsOmitted` (`retro.ts:606-617`); `windowHeldLandingsReport` reads injected `readHeldLandings`, caps at `RETRO_MAX_HELD_EPISODES` 100 (`domain/retro.ts:218-262`); change report four keys + optional spend, collect window refusal stated.
  - VFACT-09: CEO merge-mechanism rule names `merge`, `--dry-run`, held budget actions and `--waive ci-green`, no gate-wake actions (`.opencode/agents/ceo.md:157-199`); loop supervision reuse boundary says wake path/escalation `No`, no held-landing evaluation, no loop question publication (`feature-loop-supervision.md:136-166`); INV-DM-4 names @ceo merge authority (Mode A) and human owner in Mode B.
  - VFACT-10: `ERROR_TABLE` has 15 concrete `merge.*` rows plus `merge.gate.<gate-id>.failed`; `DOMAIN_KINDS` has no landing kind (`error-table.ts:13-33,106-118,964-1119`).
  - VFACT-11: `createMergeCommandDefinition` flags `--dry-run`, `--waive-reason`, `--reland` with value flags `--waive`, `--waived-by`, `--waive-reason`, `--waive-fix-ticket`; calls `runMergeTransaction` with `dryRun` from `--dry-run`, wraps `runSerialized`, no landing config/class check (`packages/cli/src/commands/merge.ts:137-238`).
  - VFACT-12: `WORKFLOW_STATES` nine states ending `pr` (`contracts/workflow.ts:21-31`); `workflow next` calls `afterPrCompletion` hook when state is `pr` (`commands/workflow.ts:188-192,723-727`); verify gates battery has post-evaluation held hook (`commands/verify-gates.ts:234,746`); no landing evaluator exists.
- **Ticket evidence:** live `gh pr list --state merged` for 2026-12-13..2026-12-16 returns 23 merged PRs (ticket says 15 for 2026-12-13..2026-12-15); #573 body corroborates median CI 41 minutes over 23 merged PRs 2026-12-13..2026-12-16, consistent with the ticket's 42-minute CI share. The "last 13 landings: 9 no sign-off/no waiver, 4 owner gate signed, none waiver in a decision title" split is not derivable from the repository or tracker records read here.
- **Not established:** no live session/lane run was exercised; no daemon or scheduled trigger for landing/CEO wake was observed in the delivered tree; owner-gate sign-off historical counts are not reproducible from records read.

## Facet Summary
- spec_completeness: FAIL (RFIND-01, + useful RFIND-07)
- ac_quality: FAIL (RFIND-04, + useful RFIND-05)
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL (RFIND-02)
- decision_capture: FAIL (RFIND-03)
- system_spec_consistency: PASS (useful RFIND-06)
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings
1. [material|critical] spec_completeness — contract OQ-01 line 129, AC-04 line 81, PH-03-S03/PH-04-S03 (RFIND-01)
   Gap: ticket done-when requires "with the flag on, a ready change lands with no session" and problem says landing is "unattended through the night, through a compaction, and while a session is busy with another lane". OQ-01 excludes any dedicated command, daemon tick, loop cycle, supervisor or external timer and anchors the pass only on the four session-invoked write-capable command paths (`workflow next` pr completion, PR-tail `push` bounded wait, `verify gates` battery path, `merge`); AC-04 narrows it to "no operator or CEO session". At pr completion CI is pending (push wait bounded by `lane.ci-wait` default 1,800,000 ms, `feature-config-layer.md:522`; #573 body records median CI 41 min over 23 merged PRs), so the pass records held `ci-not-green` and no later trigger re-evaluates when CI turns green; `feature-loop-supervision.md:151,158` states the loop evaluates no held landing and publishes no question. The contracted proof (injected facts) passes while ticket scope 1-2 / done-when 2 are unproven for session-free landing.
   Suggested remediation target: contract
   Suggested fix: define the session-free trigger or bounded wait by which a change becoming ready after the last command actually lands (or declare the dependency supplying it), record the CI-wait/median-CI bound, and add a proof.

2. [material|major] cross_artifact_consistency — contract DEC-04 line 123, API-05 line 56, OQ-02 line 131 (RFIND-02)
   Gap: ticket Order says "The wake uses the same mechanism as the wake of a lane's session in #562"; DEC-04/OQ-02 use one owner-audience blocker question and assert it shares "the one wake mechanism GH-562 is to deliver". #562 (OPEN, no PR) delivers engine start/resume of the role/lane session by state (scope 2 and 4); #563 (OPEN) delivers typed asks with an engine-started addressee session and excludes owner messaging through that channel. Delivered `feature-loop-supervision.md:151,158` says the loop shares no wake path, publishes no question and evaluates no held landing; Mode A @ceo consumes status typed-questions on its next iteration (`feature-autonomous-delivery.md:83`). The owner-audience question is not #562's wake mechanism, so the contract rests on a false claim about #562 and ticket done-when 3 ("the ceo is woken once") is unproven without a running CEO loop.
   Suggested remediation target: contract
   Suggested fix: state the delivered wake path truthfully and align the gate wake with #562's engine-started session wake (or record the divergence as a decision/open question needing PM/owner input), with a proof over the actual wake path.

3. [material|major] decision_capture — contract flags.active line 500, goal/scope lines 42-50 (RFIND-03)
   Gap: `flags.active` includes `irreversible` and `protected-path` (PM commit c88e34be5 after contract revision 2), but those late-confirmed add-ons are not discharged. `irreversible` owes "a rollback plan" and "sign-off" (`change-brief.ts:403-406,431-434`); `change-lifecycle.md:251` says the irreversible sign-off includes the rollback plan add-on and owner gates are materialized with `blockers sync`. The contract contains no rollback plan or `flags.risks` entry (grep finds only PH-05-S04's "additive rollback note" on the changeset) and `jaiship blockers list GH-565` reads revision 0 with no owner gate materialized. Declared path `.opencode/agents/ceo.md` matches protected map `.opencode/agents/**` (`.jaiship/config.yaml:261-265`), making the protected-path owner gate applicable on that diff. The contract's scope claims active add-on evidence but names only acceptance-first, characterization and the consumer check.
   Suggested remediation target: contract
   Suggested fix: add a rollback-plan decision and `flags.risks`, cover the protected/irreversible add-ons, and have PM run `blockers sync GH-565` to materialize the owner gates for owner signature before completion.

4. [material|major] ac_quality — contract AC-08 line 85, PROOF-08 line 145, PH-05-S01 line 338 (RFIND-04)
   Gap: the shadow-to-CEO comparison required by ticket scope 5 / done-when 1 is not deterministic or testable. AC-08/API-06/PROOF-08/PH-05-S01 name `agreement` agree|disagree|unobserved but never define the predicate over `(class, engineAction, ceoDecision)` that yields them. PROOF-08 maps "an answered gate question" to `bounced` for every answer, collapsing the three ordered options sign the owner gate, waive with recorded reason and bounce with resume prompt (AC-05) into one outcome, so a CEO who signs or waives through the question is reported bounced; held-question answers are unmapped. Any mapping can pass a proof, leaving "report compares them with the ceo's decisions" and "flag turned on per repository only after the two agree" unproven.
   Suggested remediation target: contract
   Suggested fix: define the closed `ceoDecision` derivation per choice/record precedence and the closed agreement predicate across all classes and actions, then update PROOF-08/TC-08/PH-05-S01.

5. [useful|minor] ac_quality — contract AC-01 line 68, AC-03, API-03 (RFIND-05)
   Gap: AC-03/API-03 make `verdict {gateSet schemaVersion and ids, verifiedAt, headSha, result}` mandatory on every merge.landing-decision record, while AC-01 maps "dry-run verdict refusal or not ready" to held `verdict-not-ready`. The delivered dry run returns a refusal before `appendVerification` for resolution/read failures (`merge-transaction.ts:2540-2635`), and `MergeDryRunReport` carries no gateSet/verifiedAt (`merge.ts:494-521`), so no consumed gate-verification record exists to supply those fields on a refusal. Spell out the refusal verdict envelope or make the verdict object optional/per-reason.
   Suggested remediation target: contract
   Suggested fix: state how a refusal fills or omits `verdict` (or map refusal to evidence-unavailable) so the record validator and AC-01 agree.

6. [useful|minor] system_spec_consistency — contract work.impactAnswers line 422 (RFIND-06)
   Gap: the `doc/spec/nonfunctional.md` impactAnswer says "only the routed and change-shard kind counts move from 63 and 15 to 64 and 16", but `nonfunctional.md` contains no 63/15 record counts; its only relevant text is the `delivery.state.split.v1` sidecar sentence (`nonfunctional.md:322-328`), unchanged by this change.
   Suggested remediation target: contract
   Suggested fix: correct the impact reason; leave the path out of `goal.docs`/PH-06 only if no current-truth count lives there.

7. [useful|minor] spec_completeness — ticket evidence GH-565 line 17 (RFIND-07)
   Gap: historical evidence not reproduced as stated. Ticket (created 2026-12-16T03:51:54Z) reports 15 merged PRs for 2026-12-13..2026-12-15; live `gh pr list --state merged` for 2026-12-13..2026-12-16 returns 23 merged PRs, while #573 body corroborates median CI 41 minutes over 23 merged PRs 2026-12-13..2026-12-16. The "9 of 13 needed no sign-off, 4 owner-gate, none waiver in a decision title" split is not derivable from records read here. Contract criteria do not depend on these counts.
   Suggested remediation target: contract
   Suggested fix: record the verified cohort or drop unverified counts from the ticket reliance; no contract criterion change required.

## Decision routing
- RFC-01/RFIND-02 (wake mechanism vs #562) and RFIND-03 (owner gates/rollback sign-off) route to the contract author through PM; no human pause is requested at this gate. RFIND-03's owner signature remains due before completion, not before this pre-code read.
- RFIND-04/05/06 are change-scoped contract corrections. RFIND-07 is a reproduction note; no decision record proposed.
