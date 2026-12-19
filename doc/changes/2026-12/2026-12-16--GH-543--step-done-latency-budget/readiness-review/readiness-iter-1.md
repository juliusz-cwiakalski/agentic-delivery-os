# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-543
Date: 2026-12-16
Reader: pre-code-reader (readiness-reviewer)
Contract: chg-GH-543-contract.yaml revision 2, shape phased, tier full
Flags: contract, thin-coverage, first-of-a-kind, environment-bound, irreversible, protected-path, data, security
Pause Required: no

## Facet Summary

- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: FAIL
- system_spec_consistency: PASS
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

Every facet carries at least one recorded finding; a facet FAILs only on a material finding. Four facets fail on RFIND-01 to RFIND-04.

## Reproduction

Established, with the command or line read:

- Ticket: `gh issue view 543 --json ...` returns an OPEN issue, labels bug and priority:medium, milestone M6: Efficient change delivery, no comments. The ticket asks for a duration split (step record, state write, commit hooks, commit lint, signing, telemetry record), bounding each part, moving non-step work out of the call or behind the async outbox, covering the timed-out-suite and signing rerun cases; its acceptance criteria are median under 30 s and p90 under 90 s on a five-lane host, per-part telemetry, and `pnpm check` green.
- `jaiship context bundle GH-543 --for pre-code-reader --ref GH-543` prints a manifest only: `missing: ticket — the tracker read was not supplied`. Sections were read with `jaiship context get` (7 fetches); `--section ticket` refuses `change.schema.invalid`.
- `jaiship plan validate GH-543` returns valid, artifact `yaml:chg-GH-543-contract.yaml`, tier full, readyForDevelopment true.
- `jaiship review rounds allowed GH-543 --reader pre-code-reader --round 1` returns allowed, ceiling 3.
- `jaiship brief change GH-543` lists unmet add-ons: data (the pre-code reader, a concurrency rehearsal, acceptance tests written first), security (a security-aimed review, acceptance tests written first), thin-coverage (characterization tests first).
- `jaiship contract classify GH-543 --paths <the 32 declared paths> --role pm` (a read; nothing written, tree clean after) proposes 13 flags: data and security from history (owner-role confirm), thin-coverage from `packages/cli/src/edge.ts` coverage 21% against the declared 0.6.
- VFACT-01: `packages/cli/src/production.ts:11405` awaits `runPreflight(preflightRuntime, ref)` in `admission`; `packages/cli/src/commands/step.ts:383-389` awaits admission before the already-done check at :403. The function is wired only into `stepRuntime` (:11458).
- VFACT-03/04: `commandCheck` in `packages/core/src/domain/preflight.ts` awaits `runtime.runCommand` for every `citedCommands` slot with no dedupe; `COMMAND_POLICY_RUN_TIMEOUT_MS` is 120_000 (`packages/adapters/src/host/command-policy-runner.ts:31`).
- VFACT-05/06/07/08 reproduce at the cited lines (`git/commit.ts:253-254`, `file/commitlint.ts:61,153`, `commit-act.ts:460-490`, `edge.ts:1224-1297`, `contracts/state.ts:407`, `contracts/outbox.ts:22`).
- Latency mechanism, this change as its own sample: `git log` shows head `3da0e6106` committed at 14:57:53+01:00; `events.jsonl` sequence 8 records the `change.preflight.v1` gate.outcome for that head at 14:02:18Z (15:02:18+01:00) after 57 cited-command executions. The run was launched in the background before that commit (pm-notes), so it spanned it and lasted at least 4 min 25 s. Thirteen of the 57 executions are the same `pnpm typecheck`.
- The step commit's message renders deterministically (`composeMessage`, `production.ts:9766`) and passes a `draft`, so `resolveMessage` makes no model call (`commit-act.ts:256`).
- Recorded outcome shape: `packages/cli/src/commands/preflight.ts:73-77` records each gate as `{gateId, verdict, reason}` where `reason` is the first miss code only; the payload carries `headSha`, which `gateVerdict` (`production.ts:10709`) never compares.

Not reproduced:

- The 3.0 and 3.2 minute medians, the 5.4 minute p90 and the claim that latency is independent of the state service. That harness telemetry is not reachable through a typed command here, and `step done` was not run because it writes. The mechanism above is consistent with the ticket's numbers but is not a measurement of them.
- Any five-lane host measurement; nothing in the contract plans one (RFIND-02).

## Findings

Recorded through `jaiship review finding add-batch` in two commits (the `Findings` trailer cap admits seven per call): `1e59c3625` (RFIND-01 to 07) and `b56d7f4c8` (RFIND-08 to 11).

1. [material|critical] plan_coverage — contract#work, flags
   RFIND-01, category contract. Active `security` and `data` flags owe acceptance tests written first; `data` also owes a concurrency rehearsal and `thin-coverage` characterization tests first. The contract schedules none of them: zero mentions of acceptance, no `tests/acceptance/**` path, its only executor is doc-syncer (PH-05, line 308), and DEC-07 confines every proof to coder-extended existing suites that the preflight cites on base.
   Gap: `jaiship brief change GH-543` reports the add-ons unmet; `.opencode/agents/acceptance-author.md` process 5-7 and `.opencode/agents/pm.md:362,422` require the acceptance author before the coder. Expected-red acceptance tests added to a cited suite would redden the base `commands` gate and refuse `step done`, so delivery stalls or the role rule is broken. Same repo precedent: GH-527, GH-533 and GH-540 RFIND-01.
   Suggested remediation target: contract.
   Suggested fix: add a decision that schedules the add-ons, an acceptance-author phase ordered before the first coder phase declaring a new `tests/acceptance/<name>.acceptance.test.ts` (never a command vector over it until it exists), acceptance criteria with proof obligations and tests, a named concurrency rehearsal, and a characterization-first step or an explicit statement that the green base run of the existing suites discharges it. Otherwise obtain an owner answer removing `data` and `security`.

2. [material|major] spec_completeness — contract#goal.nonGoals NG-05, proofs PROOF-01/PROOF-04, criteria AC-04
   RFIND-02, category contract. Ticket AC-1 (median under 30 s, p90 under 90 s on a five-lane host) has no criterion and no proof.
   Gap: NG-05 excludes any wall-clock measurement and PROOF-01 and PROOF-04 declare the host measurement notProven. AC-04 checks declared constants only; no criterion makes code compare an observed duration with its bound, and only the commitlint 10 000 ms timeout is enforced. All 14 VFACTs are `kind: read`, so none measures where the three minutes go, and the ticket's own cohort (1.4 min before the fence backoff landed) is neither confirmed nor excluded. Fence waits stay unbounded (`packages/core/src/state/index.ts:391-394`: 8 000 ms default, 30 000 ms cap per fenced write; three fenced writes per call) and a `state.lock.busy` refusal makes the coder rerun (`.opencode/agents/coder.md:96`). The change passes its gates with the ticket's headline requirement unproven.
   Suggested remediation target: contract.
   Suggested fix: add a criterion and a proof obligation (method command) that measures real `jaiship step done` calls on the delivery host through the new telemetry and records median and p90; make the telemetry report a bound breach per part so the declared bounds are evaluated against observed durations; add a measured VFACT for the latency composition on base, or have the PM record the owner's acceptance that AC-1 is verified operationally.

3. [material|major] decision_capture — contract#decisions DEC-01, notes (Risk 1), goal.nonGoals NG-04
   RFIND-03, category contract. DEC-01 removes the fresh check the spec assigns to the step done admission guard without recording what replaces it or what then backs the step commit's verify evidence.
   Gap: `doc/spec/features/feature-preflight.md:212` names that guard as the mitigation for a stale preflight, and `tests/behaviour/preflight-admission.test.ts:1-5` states that admission re-runs the checks on the current base, never assumed. `packages/cli/src/commands/step.ts:560-564` renders `verdict: "pass"` for every declared verify slot and NG-04 forbids changing commit messages, while AC-01 forbids running any cited command. After the change only the coder's own earlier run (`.opencode/agents/coder.md:94`) backs a tool-rendered pass. The Risk 1 note premises the mitigation on skipping "only duplicated inline execution", which is false for the roughly 55 cited slots nobody else runs on the current tree.
   Suggested remediation target: contract.
   Suggested fix: record in DEC-01 that the guard no longer verifies the step's verify commands and decide what backs the evidence: keep a bounded run of the step's own verify slots, or change the rendered evidence to state it is executor-attested (relaxing NG-04), or accept the trust shift explicitly with the control that replaces it. If the PM judges this precedent-setting for the system's evidence model, route a decision record under `doc/decisions/**` through @decision-advisor.

4. [material|major] plan_doc_update_coverage — contract#goal.docs, work PH-05
   RFIND-04, category contract. `goal.docs` and PH-05 omit the pages that document the admission guard being changed.
   Gap: `doc/spec/features/feature-preflight.md:49` ("the `step done` write keeps its declared admission guard"), :183 and :212; `doc/planning/oss-tooling/milestones/m6/commands/workflow.md:91`; and the `preflight-admission.test.ts:1-5` header. The contract has zero mentions of either page, VFACT-14 surveyed only the seven listed documents, and `tests/checks/doc-conformance.test.ts:4034-4042` already pins the guard phrase on `feature-preflight.md`. AC-09's "no contradicting sentence" therefore passes while the system spec keeps stating a control the change removed, and the Risk 1 mitigation "docs state the boundary" is delivered by no phase. Repo precedent treats a `doc/spec/**` page that must change but is in no phase as failing this facet.
   Suggested remediation target: contract.
   Suggested fix: add `feature-preflight.md`, the M6 `workflow.md` page and the test header to `goal.docs` and PH-05's paths, and extend AC-09 and TC-09 to cover them.

5. [useful|minor] ac_quality — contract#criteria AC-03, decisions DEC-02/DEC-03
   RFIND-05, category design. The split is not exhaustive: no part covers the secret scan and git processes (`commit-act.ts:365-435`), the commit-effect fenced writes (`edge.ts:1238-1297`) or the phase-boundary compaction evaluation (`step.ts:602`), and part boundaries are undefined.
   Suggested remediation target: contract. Suggested fix: define each part's start and end and add an unattributed remainder or state that totalMs is their sum.

6. [useful|minor] ac_quality — contract#criteria AC-06, decisions DEC-02
   RFIND-06, category design. Lowering the commitlint timeout from 15 000 ms to 10 000 ms turns a slow but valid commitlint into a refusal that makes the lane rerun the call.
   Suggested remediation target: contract. Suggested fix: record the risk and either keep 15 000 ms or justify 10 000 ms with a measured commitlint start time.

7. [useful|minor] cross_artifact_consistency — contract#criteria AC-02
   RFIND-07, category contract. The recorded-red refusal cannot name the failing command and carries no next command (`preflight.ts:76`); the ticket's timed-out suite is mapped to a commitlint timeout instead.
   Suggested remediation target: contract. Suggested fix: have the red refusal name `jaiship preflight <ref>` and state that a rerun executes no suite.

8. [cosmetic|nit] cross_artifact_consistency — contract#goal.statement
   RFIND-08, category contract. The goal says "six-part" while the scope, criteria, proofs and PH-03-S01 define seven parts plus totalMs.
   Suggested remediation target: contract. Suggested fix: say seven-part.

9. [useful|nit] plan_code_area_coverage — contract#work PH-06, PH-04-S02
   RFIND-09, category contract. PH-06 declares two `packages/cli/src` write paths that neither of its steps edits, and PH-04-S02's "fix any production defect in packages/cli/src" exceeds its listed files.
   Suggested remediation target: contract. Suggested fix: drop the stray paths and bound PH-04-S02 to named files.

10. [useful|minor] process — outside the change's scope
    RFIND-10, category process. The pre-code-reader bundle serves no ticket section for GH-543 (`missing: ticket — the tracker read was not supplied`; `context get --section ticket` refuses `change.schema.invalid`), and the preflight's typed-block check skipped for the same reason. No existing ticket is known to track it; a ticket must be filed or the existing one named (PM decides; the reader creates none).

11. [useful|minor] process — outside the change's scope
    RFIND-11, category process. `review finding add-batch` cannot record the input its handler accepts: a bare YAML list is refused because the production parser refuses an array root (`review.ts:474`, `production.ts:11607`), and eight or more findings are refused `fallback.internal` because the single `Findings` trailer exceeds the 100-character cap (`messages/registry.ts:160`, `contracts/message.ts:141`). Neither refusal wrote a byte. The verb is absent from the family help page. A ticket must be filed or the existing one named.

## Decision routing

- `change`: the evidence semantics of the step commit after recorded-outcome admission and the proof form of ticket AC-1 belong in the contract's decisions (RFIND-02, RFIND-03).
- `system` (proposed, PM to judge): removing the step done guard's independent verification is a trust-model change for every change; a decision record under `doc/decisions/**` may be warranted.
- `needs_human_input`: none. No pause flag.

## Tooling notes for this round

- `review finding add-batch` landed in two calls because of the trailer cap described in RFIND-11; a first attempt with a top-level list and a second with eleven entries were refused with no write.
- The bundle's human output is a manifest; the seven sections cost seven `context get` fetches (the brief reports this reader at 350% against the 10% target), a signal and not a gate.

## Next command

`jaiship workflow next GH-543` (the fold reads the recorded verdict). On NOT_READY the PM reopens the contract: `jaiship workflow reopen GH-543 contract --reason RFIND-01`, naming the blocking finding.
