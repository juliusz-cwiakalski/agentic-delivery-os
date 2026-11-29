---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://www.x.com/juliusz)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/09-open-points.md
---
# 09. Open points

Answer inline under each question, on the `Answer:` line. A question marked **P1** blocks the
first slice; a question marked **P2** has a default that is safe to build on and can be
changed later. If you disagree with a default, write the new rule; the design will be updated
before the slice starts.

**Status, 2026-11-29: nothing here is open.** Every question carries an answer. Each answer names
its authority, because they are not the same thing:

- **Owner** means the owner answered it himself on 2026-11-29.
- **Owner direction** means he set the direction and delegated the mechanism to the CEO.
- **CEO under delegated authority** means the owner delegated the remaining choices and this is
  the recorded default, not an owner statement in his words.

The dispositions are decisions 66 to 76 of `14-review-decisions.md`; the older decisions 44 to 65
stand as written and are amended only by a line that names the amending decision. A later change
to an answer is one superseding decision, never an edit of the dated answer.

## Scope and tiers

### Q1. What are the S, M, and L thresholds?

Priority: **P1**.

Why it matters: the tier decides the artifact set, the review depth, and the gate cost. A
threshold that is too low turns a small fix into a ceremony; too high lets a risky change
through a light gate.

Options:

- A: S up to 300 changed lines and 10 files, no contract change; M up to 3,000 lines and 40
  files, local contract; L above that, cross-cutting contract, security, or data migration.
- B: by risk class only, not by size.
- C: by the number of phases in the plan.

Default: A, with a re-tier by the readiness gate.

If wrong: either ceremony on small changes or a light gate on a risky one.

Answer:

**Answered (2026-11-28):** Size in lines does not classify. A change is classified at intake on three facts: the surface it touches (risk flags), the number of decisions it needs, and the oracle of its repository. Option A's numbers remain only as an escalation tripwire, counted on non-artifact lines, never as a classifier. See `15-classification-and-rounds.md`, sections 1 to 4.

### Q2. Should S changes collapse the eleven phases?

Priority: **P2**.

Why it matters: a 200-line fix does not need a 25-section specification and a 6MB readiness
read. But the review, the gates, the DoD, and the pull request are the safety net.

Options:

- A: collapse clarify and specification, keep a one-page contract, a test list, a file-list
  plan, one review, the gates, the DoD, and the pull request.
- B: keep all eleven phases for every change.
- C: a separate lite lifecycle with its own phases.

Default: A for S, full for M and L.

If wrong: cycle time or rigor.

Answer:

**Answered (2026-11-27):** Yes. Slimmer versions for S changes, including collapsed phases where it is safe. The contents of each tier still need review; every tier keeps acceptance criteria, tests, a review, the gates, the DoD, the pull request, and provenance.

**Contents (2026-11-28):** Only the light shape collapses. It is one contract card written by the PM at intake, a tool preflight, one reviewer, the gates, the DoD and the pull request. Every other shape uses the same single contract, grown with a decision log and phases, plus an adversarial reader before coding and a review aimed at the risk. The test plan and the plan are sections of the contract, not separate artifacts. See `15-classification-and-rounds.md`, sections 3 and 5.

### Q3. Is the specification fully structured or a hybrid?

Priority: **P1**.

Why it matters: this is the biggest design choice in the pack. A fully structured
specification loses the rationale or hides it in blobs; a hybrid keeps a typed contract and
bounded prose.

Options:

- A: hybrid, a typed contract plus 300/700/1,200 words of prose by tier.
- B: fully structured, no prose.
- C: prose only, with a small typed header.

Default: A.

If wrong: either a form that nobody reads or a 100KB document that nobody parses.

Answer:

**Answered (2026-11-27):** Hybrid: a typed contract plus declared free-text extension fields, used where useful and skipped where not. The backdoor is a declared slot with an audience and a budget.

## Schemas

### Q4. Which ID prefixes should be added to the catalog?

Priority: **P2**.

Why it matters: the catalog-before-create rule (R1) requires an entry before a prefix is used.
The pack proposes `AC-`, `RSK-`, `PRE-`, `ACT-`, and `M<n>-G<nn>`; it reuses `API-` for
interfaces.

Options:

- A: add all five.
- B: add `AC-` and `RSK-` only; reuse `OQ-` for preconditions and `DEC-` for actions where
  possible.
- C: let the implementer choose and register at implementation time.

Default: A, with a collision check by the catalog owner.

If wrong: a prefix collision or a rename later.

Answer:

**Answered (2026-11-28):** Use the catalog (`../id-prefix-catalog.md`), and register before minting. Reused as they are: `TC-`, `DEC-`, `OQ-`, `NG-`, `F-`, `API-`, `ALT-`, `EVT-`, `DM-`, and the repo-local `INVAR-` when a criterion asserts a repository invariant. To register, all change-local with the contract as the allocator: `AC-` (a criterion: an example, a property or a vector table), `PROOF-` (an obligation; the catalog's own vetted form), `FACT-` (a verified fact of the diagnosis), `PH-` (a phase; a step is `PH-02_S03`), `FIND-` (a reader's finding) and `RSK-` (a risk statement). Not registered: `PRE-` (a precondition is the given of a criterion), `ACT-` (confusable with `AC-` under rule R5, and next actions need no durable reference), and the milestone goals (deferred). Rule R11 is the catalog owner's check; `PH-` is the one to confirm. See `15-classification-and-rounds.md`, section 10.

**Corrected (2026-11-29):** `FACT-` and `FIND-` are not the rows. The registered prefixes are `VFACT-` and `RFIND-` (decision 41), and a step is scoped with a hyphen, `PH-02-S02`, under rule R12 (decision 46).

**Corrected after the critique (2026-11-28):** the verified-fact prefix and the finding prefix are proposed as `VFACT-` and `RFIND-`, so that neither is confusable with an existing prefix under rule R5; the names are the catalog owner's (decision 41). The contract allocates `AC-`, `PROOF-`, `VFACT-`, `PH-` and `RSK-`; the tool allocates `RFIND-` in the change's event log.

### Q5. Should test cases become executable specifications?

Priority: **P2**.

Why it matters: a Gherkin-style case is executable but duplicates the test code and adds a
toolchain. A document case with a test path is cheaper but can drift from the test.

Options:

- A: keep the case as data with a test path; the test file is the executable.
- B: make the case executable (Gherkin or a custom runner).
- C: generate the case from the test's titles.

Default: A.

If wrong: duplication or drift.

Answer:

**Under discussion (2026-11-28):** the proposal is `16-testing-in-a-change.md`; the decision is tracked as Q47.

### Q6. Should the specification's prose live in the YAML or in a separate Markdown file?

Priority: **P2**.

Why it matters: one file is easier to keep consistent; two files are easier to read and
review as prose.

Options:

- A: one YAML with block scalars; a separate rationale only for L.
- B: a YAML contract plus a Markdown specification.
- C: Markdown with a YAML front matter.

Default: A.

If wrong: readability or parsing complexity.

Answer:

**Partially answered (2026-11-27):** in the same artifact as declared extension fields; no separate prose file by default. A separate rationale file remains an L-tier option.

**Answered by Q35 (2026-11-28):** everything the tool writes is YAML, so the contract is one YAML file with declared free-text slots and no separate prose file.

### Q7. Should coverage be stored or derived?

Priority: **P2**.

Why it matters: a stored coverage table is fast to read but can drift; a derived one is
always right but costs a computation on every read.

Options:

- A: stored, tool-generated, lint-checked.
- B: derived on read.
- C: stored as a cache with a hash.

Default: A.

If wrong: drift or latency.

Answer:

**Answered (2026-11-28):** Coverage in this pack is traceability: every criterion has at least one obligation, and every obligation resolves to a test that executed. It is not line or branch coverage. With one contract it is a join inside one file, so the lint derives it and nothing is stored (option B). Line and mutation coverage are optional obligations. See `16-testing-in-a-change.md`, section 7.

## Context

### Q8. Are the bundle budgets right?

Priority: **P1**.

Why it matters: the budget is the trade-off between a complete context and a small one. The
proposal is PM 8KB, coder 16KB, reviewer 24KB, readiness 12KB, plan-writer 32KB,
test-plan-writer 24KB, spec-writer 32KB, doc-syncer 16KB, runner 4KB, pr-manager 12KB,
retrospective 32KB.

Options:

- A: as proposed, adjust after the pilot.
- B: smaller, with more on-demand fetches.
- C: larger, with fewer fetches.

Default: A.

If wrong: token waste or a high bundle fetch rate.

Answer: to be honest I'm not sure if having strict budgets is proper way to go - the budget would strongly depend on the size of the change. We cannot make it fixed (and this issue works both ways - for small change having a context budget too high would be a poetential waste). What I really think is that we should encode ruels that we put there only things that are really relevant for effective dleivery, we avoid fluff, filler words, we avoid repeating same information in multiple context etc. I really like this test: "would removing this word/phrase/sentence reduce accuracy/value/content of the artifact? if no then it can be removed". In other words we should aim for as small artifacts as possible but not smaller. And this applies to everything we store: ticket content/descriptions/comments, to the specs docs, architectures etc. I'm open to re-discuss it and you can try to convince me we should have strict limits but then also explain how to addres a huge change that would just loose if we set strict limit on artifact.

**Recorded (2026-11-28):** No fixed budget per role. Content follows the removal test: if removing a word, a sentence or a section would not lower accuracy, value or content, it goes. Nothing is repeated across sections. A ceiling scales with the contract (per criterion, decision and phase) and warns rather than refuses.

### Q9. What is the acceptable bundle fetch rate?

Priority: **P1**.

Why it matters: the bundle fetch rate is the main evidence that the context contract is right. A
fetch that causes rework is worse than a whole-file read.

Options:

- A: 10 percent or less after two iterations; stop at 25 percent.
- B: 5 percent.
- C: 20 percent.

Default: A.

If wrong: the bundle is either too thin or too fat.

Answer: No strong preference here - this should come from the data collected and probably we could adjust it form time to time after we introduce the new structure and tooling and see. We can start with A.

**Recorded (2026-11-28):** Start with A; set it from the data and adjust it over time.

### Q10. Should the bundle be Markdown or JSON?

Priority: **P2**.

Why it matters: Markdown is cheaper for an LLM to read; JSON is easier for a tool to
compose and diff.

Options:

- A: Markdown for the agent, JSON for the tool.
- B: JSON only, rendered by the agent.
- C: Markdown only.

Default: A.

If wrong: tokens or tooling complexity.

Answer:

**Confirmed (2026-11-28):** Markdown for agents, JSON for tools.

### Q11. Should the reviewer's bundle include the diff or only a summary?

Priority: **P2**.

Why it matters: the diff is the review's primary evidence, but it can be large and is already
in git.

Options:

- A: a summary plus the ACs and tests; the reviewer reads the diff from git.
- B: include the diff in the bundle.
- C: include only the changed hunks that touch a declared path.

Default: A, with C as a follow-up if the reviewer fetches the diff too often.

If wrong: token waste or a blind review.

Answer:

**Answered (2026-11-28):** The reviewer's bundle carries the contract sections that frame the diff (goal, acceptance criteria, the oracle with its commands and expected outputs, decisions, risk flags); the diff is read from git. The reviewer reproduces, mutates and tries to break; it does not check the template. Findings about wording or format never earn another round. See `15-classification-and-rounds.md`, sections 5 and 6.

### Q12. Should the PM brief include decision rationale or only summaries?

Priority: **P2**.

Why it matters: the PM needs the choice, not the essay, but a decision without its rationale
can be re-litigated.

Options:

- A: summaries; fetch the rationale on demand.
- B: include the rationale for accepted decisions.
- C: include the rationale only for decisions marked `global: true`.

Default: A.

If wrong: token waste or a re-litigated decision.

Answer: Let's think about it. My gut's feeling is that giving explanation on why we want to do something increases judgement and output quality. But do we have to explain all the alternatives that were rejected with reasoning? probably not (unless this is relevant for delivery or if providing this rationale would change a way how delivery is done). So seems we end up with option A?

**Recorded (2026-11-28):** Option A. The brief carries the purpose of a decision in one line, because the why improves judgment. Rejected alternatives stay out unless they change how the change is delivered.

## Tooling and provenance

### Q13. Should tool writes always auto-commit, or batch per facet revision?

Priority: **P1**.

Why it matters: always-commit gives provenance per field but a noisy history; batch gives a
clean history but a larger blast radius per commit.

Options:

- A: always commit, squash at merge.
- B: batch per facet revision, with a `facet commit` command.
- C: always commit for the PM context, batch for the specification and the plan.

Default: A.

If wrong: noise or a lost provenance.

Answer:

**Answered (2026-11-27):** Always commit. The tool commits are the audit trail; the squash merge is the one commit per change.

### Q14. Should hand-editing be a hard failure from day one?

Priority: **P1**.

Why it matters: a hard deny is the strongest control, but it can block a legitimate repair
during the migration.

Options:

- A: detection and a human import first; a path deny after the pilot.
- B: a hard deny from day one.
- C: detection only, never a deny.

Default: A.

If wrong: a blocked lane or a silent hand edit.
Answer:

**Answered (2026-11-27):** Detection first; deny writes after the pilot. A manual edit is attribution, not prohibition; a broken artifact may be repaired through the repair path.

### Q15. Does the harness support a path-scoped deny for `edit`, `write`, and `read`?

Priority: **P1**.

Why it matters: prevention is stronger than detection. If reads cannot be denied, the bundle
rule relies on instructions and measurement.

Options:

- A: deny `edit` and `write`; reads rely on instructions.
- B: deny all three.
- C: no deny; CI only.

Default: A, with B if the harness supports it.

If wrong: the read path does not change and the token win is lost.

Answer:

**Answered (2026-11-27):** Invisible by default: instruct agents to use the tool, do not share the artifact location, detect bypasses. No hard read deny; add a write deny later if accidental edits show.

### Q16. Should the tool commit be signed?

Priority: **P2**.

Why it matters: a signature proves the committer, not the content. It adds key management and
rotation.

Options:

- A: no; the trailer and the CI check are enough.
- B: sign every artifact commit.
- C: sign the merge commit only.

Default: A, with C if tamper evidence is wanted.

If wrong: complexity without a real gain.

Answer:

**Answered (2026-11-27):** Not a prerequisite. The commit trailer plus the CI check is enough; signing is optional.

### Q17. Should a human import be allowed without a waiver?

Priority: **P2**.

Why it matters: the import is the escape hatch for a review fix; a waiver makes it visible.

Options:

- A: allowed with a recorded waiver.
- B: allowed without a waiver.
- C: not allowed; humans use the typed commands.

Default: A.

If wrong: either friction or a silent edit.

Answer:

**Explained and proposed (2026-11-28):** the import is the migration case: bringing a file into the managed form outside the typed commands, for example a hand repair of a broken artifact or a draft written elsewhere. Q14 already answers it: such an edit goes through `change repair`, which validates, commits and records who repaired it, so no separate waiver is needed. The owner accepted this on 2026-11-28: Q17 is closed as superseded by Q14.
**Renamed (2026-11-29, decision 59):** the command is `state repair <ref> --file <path>`.

## Workflow

### Q18. Should plan-phase completion be a new command?

Priority: **P2**.

Why it matters: the lifecycle has one `delivery` phase; the plan has several phases. A
per-phase completion is what makes the handover and the bundle work.

Options:

- A: `jaiship plan phase complete <ref> --phase P3 --handover <file>`.
- B: reuse `jaiship phase complete` with a `--plan-phase` flag.
- C: no per-phase completion; the handover is recorded separately.

Default: A.

If wrong: a missing handover or a confusing double state.

Answer:

**Answered (2026-11-28):** Yes, a dedicated command, and it covers steps as well as phases
(`step done <ref> P2-S3`). It records an event and never edits the contract; the state is a
fold over the events. At a phase boundary the handover is its argument. See
`15-classification-and-rounds.md`, section 7.

**Corrected after the critique (2026-11-28):** the step form is `PH-02_S03`, one grammar for phases and steps everywhere: `step done <ref> PH-02_S03` (decision 41).
**Superseded (2026-11-29):** the step form is `PH-02-S03` (decision 46, Q55).

### Q19. Should a handover be required for every phase?

Priority: **P2**.

Why it matters: a handover is the next coder's memory, but a one-phase S change does not need
one.

Options:

- A: required when `handover.required` is true; default true for L, false for S.
- B: required for every phase.
- C: optional everywhere.

Default: A.

If wrong: overhead or a lost context.

Answer:

**Partially answered (2026-11-27):** the handover is the essence. Required when the next phase needs it; default true for M and L, false for S.

**Confirmed (2026-11-28):** A handover is required whenever the next phase runs in a fresh session, so never in a one-phase change. It is the only carrier of cross-phase facts: what changed and what the next phase must adjust to. It carries evidence references, not evidence bodies.

### Q20. Should a review finding that changes the contract reopen the specification?

Priority: **P2**.

Why it matters: a contract change is not a fix; it is a new decision. Reopening is the honest
path, but it costs a loop.

Options:

- A: yes, with the finding as the gap.
- B: no; the coder fixes it and the reviewer accepts.
- C: the PM decides per finding.

Default: A.

If wrong: a silent contract change or an unnecessary loop.

Answer:

**Answered (2026-11-28):** Yes, as a new revision of the contract with the finding as the reason. Only the forward-useful sections are updated; no retroactive document is written for work already done.

### Q21. Should the readiness gate be able to raise the tier?

Priority: **P2**.

Why it matters: a change that outgrew its tier needs more artifact, not less.

Options:

- A: yes, with a recorded re-tier.
- B: no; the PM decides.
- C: the gate can only fail, not re-tier.

Default: A.

If wrong: a light gate on a risky change.

Answer:

**Answered (2026-11-28):** Yes. Any gate can add a risk flag or move a change to the heavier shape, and nothing is de-escalated without a recorded decision. Escalation keys on the finding's category and materiality (design, contract, security, data, code), never on a severity word alone.

## Parallelism

### Q22. File-level or folder-level conflict granularity?

Priority: **P2**.

Why it matters: file-level is precise but costs plan effort; folder-level is cheap but
over-serializes.

Options:

- A: file-level, with a folder summary.
- B: folder-level.
- C: file-level for writes, folder-level for reads.

Default: A.

If wrong: over-serialization or a missed conflict.

Answer:

**Answered (2026-11-28):** Both, and the planner decides: one file in a large folder is listed as a file; most of a folder is listed as the folder. The existing scope keys stay (files, folders, packages), and any overlap of write scopes is a conflict.

### Q23. Should an undeclared path fail the pull-request audit?

Priority: **P2**.

Why it matters: a hard failure catches drift but can block a legitimate fix; a recorded drift
is softer.

Options:

- A: fail for L, record for S and M during the pilot.
- B: fail for every change.
- C: record only.

Default: A.

If wrong: friction or a silent drift.
Answer:

**Answered (2026-11-27):** Record and learn. Fail only a path outside the change's scope or a protected area; the merge authority resolves an ordinary conflict.

### Q24. Should read-only contract overlap allow parallel?

Priority: **P2**.

Why it matters: a consumer that does not write the contract can run beside a producer, but it
may need a re-sync.

Options:

- A: yes, with a re-sync note.
- B: no; serialize.
- C: only if the consumer is updated in the same lane.

Default: A.

If wrong: throughput or a stale consumer.

Answer:

**Answered (2026-11-28):** Model reads and writes separately on each path. Default: overlapping writes serialize, and a read-only overlap may run in parallel with a re-sync note. Then experiment with the agents' prompts (separate roles against writes only) and keep what the evidence supports.

## Milestone

### Q25. Who owns the milestone contract?

Priority: **P2**.

Why it matters: the contract is the milestone's shared memory; its owner sets the goals and
the definition of done.

Options:

- A: the PM, with the decision-advisor for the durable decisions.
- B: an architect role.
- C: the CEO.

Default: A.

If wrong: a contract without authority or a bottleneck.
Answer:

**Answered (2026-11-27):** Deferred. No milestone contract in this epic; milestones are planned in free text.

### Q26. Should the milestone verifier be a separate agent?

Priority: **P2**.

Why it matters: independence is the point of goal verification; the PM verifying its own
tickets is not independent.

Options:

- A: a separate verifier, independent of the PM.
- B: the CEO.
- C: the PM.

Default: A.

If wrong: a biased verification.
Answer:

**Answered (2026-11-27):** Deferred with the milestone contract.

## Migration and metrics

### Q27. Which ticket is the pilot?

Priority: **P1**.

Why it matters: the pilot's evidence is only as good as the ticket's representativeness.

Options:

- A: one M change, not a foundation ticket.
- B: an L change.
- C: an S change.

Default: A.

If wrong: a pilot that proves nothing.

Answer: I'm bit confused here - if we're talknig about testing the approach on pilot tickets then from my perspective we should pilot at least on one change of each size and then re-valuate/tune (or for next 10-20 changes of different size make constant re-evaluation/retro/tuning after each change). 

**Recorded (2026-11-28):** The pilot runs on at least one change of each shape, then on the next ten to twenty changes of different shapes, with a retrospective and a tuning pass after each.

### Q28. Is a 20 percent token reduction enough to continue?

Priority: **P1**.

Why it matters: the kill criteria need a number. A 20 percent reduction is a start; the
target is 30 to 40 percent after the bundle iterations.

Options:

- A: 20 percent to continue, 30 to 40 percent to scale.
- B: 30 percent to continue.
- C: any reduction, as long as the bundle fetch rate is low.

Default: A.

If wrong: a premature stop or a false success.

Answer: yeah, 20 % is good starte but I think this tuning process will never change. I'll do periodical retrospectives on all the products that I'm developing using Jaiship and tune whenrever I find some inefficiencies or figure out better way of operations. 

**Recorded (2026-11-28):** Twenty percent to continue. Tuning is permanent, through periodic retrospectives across the products built with Jaiship.

### Q29. When should the old reader be removed?

Priority: **P2**.

Why it matters: a long dual-read period is a maintenance cost; a short one breaks in-flight
changes.

Options:

- A: after two milestones.
- B: after one milestone.
- C: keep it indefinitely.

Default: A.

If wrong: maintenance or a broken migration.

Answer:

**Answered (2026-11-28):** The old reader is the compatibility code that reads the earlier files (a separate specification, test plan, plan and ledger) for changes in flight. Remove it when no open change uses those files: the tool reports that state, and in-flight changes are migrated first. No fixed period.

### Q30. What is the budget for building this?

Priority: **P1**.

Why it matters: the pack is a multi-slice product change. The first two slices are small; the
rest is larger.

Options:

- A: slice 0 and slice 1 first, then decide.
- B: all slices in one milestone.
- C: only slice 0.

Default: A.

If wrong: a boil-the-ocean failure or a missed opportunity.
Answer: To naswer I'd need to understand what is included in each slice -> could you break it down into some sort of roadmap proposal/initial tickets breakdown (each ticket should deliver value alone even if we'd stop on it and park delivery of remaining tickets from this change). Think hard and carefully on how to break it down. In general I'm ok if we break it ito only 1-3 tickets if we see that it makes no sense to deliver only part of the changes. I'd say there is no strict budget - we con work on all the required changes - the only constraint is time and return of investment (and ai/token costs to some extent but I guess if we see it's worth doing then I can pay for hte required tokens unless it takes more than 1000USD etc - then it's worth rethinging for sure).

**Partially answered (2026-11-27):** delivery shape is one epic, multiple pull requests, one milestone; slice 0 and slice 1 first, then slices 2 to 5. The budget itself is still open.

**Roadmap proposed (2026-11-28):** `17-roadmap.md`: six tickets, each worth merging on its own, in dependency order, collapsing to three. Confirm the count and the order.

**Confirmed (2026-11-28):** six tickets, delivered from the top. Each depends only on the tickets above it, and any prefix leaves Jaiship in a consistent state. The CEO is responsible for delivery and optimizes for speed.

**Revised after review 1 (2026-11-29):** nine tickets, T0 and T1 to T8, each worth merging alone and delivered from the top (`17-roadmap.md`).

## Part 3 and 4 additions

### Q41. How many extension slots should a facet have, and what is the budget?

Priority: **P1**.

Why it matters: the extension slot is the backdoor that keeps the specification from becoming
a rigid form. Too many slots recreate the prose dump; too few remove the rationale.

Options:

- A: at most three slots per facet, 80 words each, with a `useIn` audience or `archive: true`.
- B: one slot per major section, 150 words each.
- C: no limit, but every slot must declare an audience.

Default: A.

If wrong: a form with forty textareas, or a specification that cannot explain itself.

Answer:

**Partially answered (2026-11-27):** declared extension fields with `useIn`; the count and budget still need confirmation. The default is at most three slots per facet and 80 words each.

**Decided by the CEO on the owner's behalf (2026-11-28):** at most three free-text slots per contract. Each names its reader or is archived, and is never served without a reader. A guide of about 120 words each; a warning, not a refusal. A decision that needs a longer rationale belongs in a decision record.

### Q42. What should the handover prompt say?

Priority: **P1**.

Why it matters: the handover is the next coder's memory. The prompt decides whether it is an
essence or an essay.

Options:

- A: the tool drafts the five fields from the evidence; the coder edits with a three-bullet
  limit per field; the prompt names the fields and the audience (the next coder).
- B: the coder writes the handover from scratch with a template.
- C: the tool generates the handover and the coder only approves it.

Default: A.

If wrong: a missing handover, a prose dump, or a handover that does not match the evidence.

Answer: I think there is no one answer, or I don't see one answer. I would leave it to the judgment of the coder AI agent. So basically, the coder knows what is relevant in a given context and it should decide what to put there. Of course, it should not put obvious things and not things that are already in the delivery plan in the next phases, right? So it should only put there what is relevant in the context of the next phase delivery that is not yet documented, maybe something changed during delivery, etc. So I would leave this to the judgment of the Coder AI.

And of course, if the tool could supplement it by something that we can, by automation, figure out, maybe list of the files changed in the last phase, things like that could also maybe benefit. 

**Partially answered (2026-11-27):** the tool drafts the five fields from the evidence; the coder edits with a three-bullet limit per field. The exact prompt wording is still open.
**Recorded (2026-11-28):** The tool drafts the handover from events (steps done, files changed, gate results). The coder keeps, by judgment, only what the next phase needs and what is not already in the contract: nothing obvious, nothing the later phases already state, only what changed or must be adjusted to.

## Part 5 additions

These came out of the review on 2026-11-28; see `15-classification-and-rounds.md`.

### Q43. Which risk flags form the starter set, and where is the surface map declared?

Priority: **P1**.

Why it matters: the flags decide the add-ons. A flag that fires on wording puts ceremony on
harness and documentation work; a missing flag lets a risky change through the light shape.

Options:

- A: the eight flags of section 15 (security, data, contract, irreversible,
  environment-bound, first-of-a-kind, thin-coverage, protected-path), each declared in the
  repository's configuration as path patterns.
- B: a shorter set of four (security, data, contract, environment-bound), adding the others
  from evidence.
- C: flags from ticket labels only.

Default: A.

If wrong: ceremony on the wrong changes, or a light gate on a risky one.

Answer: A is ok for me. so we could define path patterns by repo and ceo/pm(other?) could maintain it, improve as retros discover discrepancies etc. on top of it PM would be able to decide case by case if thes flag should be triggered for given change. Offcourse the tickets could be flagged by the cerator as well even before PM touches the change. 

**Recorded (2026-11-28):** The surface map is path patterns per repository. The CEO and the PM maintain it through normal changes, and a retrospective proposes a correction when it finds a misfire. The PM decides flag by flag for a change, and the ticket's creator can flag it before the PM touches it.

**Corrected after the critique (2026-11-28):** the map is read from the merge base, in the lane and again in CI. A change that touches it takes the policy flag (`protected-path`) and needs the owner's sign-off; it may widen a pattern and never narrow one (decision 38).

### Q44. Are the round rules and the ceilings right?

Priority: **P1**.

Why it matters: the round rule decides most of the review cost, and the wrong ceiling either
pays for rounds without findings or cuts off a real disagreement.

Options:

- A: as in section 15: a further round only after a substantial round (one with a material
  finding); ceilings of two rounds for a small change and three for a large one (three or
  more phases, or two or more flags); past the ceiling the PM or the CEO decides.
- B: fixed ceilings of two and three, whatever the previous round found.
- C: a fixed ceiling of two for every change.

Default: A.

If wrong: review rounds that find nothing, or a disagreement ended too early.

Answer: I'm in favour of A with liberty of PM/CEO of overriding the limit in specific cases (huge changes, substantial findings in last review etc). 

**Recorded (2026-11-28):** Option A. The PM or the CEO may raise a ceiling for one change with a recorded reason, for example a very large change or a substantial finding in the last round.

### Q45. Where does evidence live?

Priority: **P2**.

Why it matters: gate outputs, logs and screenshots are large. In a tracked change folder every
agent can read them, and in the study such files made some folders tens of thousands of lines.

Options:

- A: a tool-managed store outside the tracked tree, referenced by hash or URL from events and
  handovers.
- B: a tool-owned subfolder of the change folder, excluded from every bundle.
- C: wherever the agent that produced it chose to put it.

Default: A.

If wrong: large folders and read amplification, or evidence that an audit cannot find.

Answer:

**Answered (2026-11-28):** Two classes. Persistent: the audit facts (tokens and minutes per phase and role, rounds, findings, verdict summaries); they stay with the change as events. Transient: test outputs, logs and screenshots; they live outside the committed scope, in the tool-managed store organized per repository and per change, auditable, with retention and archiving rules.

**Corrected after the critique (2026-11-28):** token figures never enter the committed capsule. They stay in the host-local telemetry; at closeout one aggregate cost record per change goes to the repository's measurement log, which is the owner's to confirm (decision 36).

**Settled (2026-11-29):** accepted as recorded, and the measurement log's spine becomes one row per change folder (decision 75).

### Q46. May the study's figures be cited in this public pack?

Priority: **P2**.

Why it matters: the rules in section 15 come from a study of private repositories. The pack's
boundary allows only figures that are already public.

Options:

- A: keep every figure out. Section 15 states the reasoning, and the evidence note stays
  local.
- B: add an anonymized evidence note with counts and ratios, without names, paths or ticket
  references.
- C: publish the study method and script, without figures.

Default: A.

If wrong: a boundary breach, or a design whose evidence nobody can check.

Answer:

**Answered (2026-11-28):** Yes. Figures from the owner's private projects may be published; they are in `18-delivery-study.md`, without names, ticket references or paths.

### Q47. Is the testing proposal right?

Priority: **P1**.

Why it matters: testing is where most delivery effort and most escaped defects meet. The
proposal decides what the coder may change, what the tool records, and who writes an
acceptance test.

Options:

- A: `16-testing-in-a-change.md` as written. Criteria and obligations live in the contract;
  tests are native; the tool records the red and the green run; the coder may not weaken an
  expectation without a contract revision; the reviewer mutates; for the `security` and `data`
  flags an independent author writes the acceptance tests first.
- B: the same, without the independent acceptance author. Every change relies on the recorded
  red evidence and on the reviewer.
- C: the same as A, with acceptance tests first by an independent author for every flagged and
  phased change.

Default: A.

If wrong: tests that pass without the fix, or a test process heavier than the change.

Answer:

**Answered (2026-11-28):** Option A. The coder writes the tests. For the `security` and `data` flags an independent author writes the acceptance tests first: the acceptance author, which is the existing test-plan-writer with that job instead of writing a test-plan document. The two remaining points stand as proposed unless objected to: one extra targeted run per obligation, and no edit of an acceptance test by the coder without a contract revision (a harness repair excepted).

### Q48. Is there an emergency shape?

Priority: **P2**.

Why it matters: a production hotfix cannot wait for the normal shape, and an ungoverned
shortcut becomes the normal route.

Options:

- A: none in this epic. A hotfix uses the flagged shape with the `irreversible` flag and a
  mandatory follow-up ticket.
- B: a named emergency shape: a card, the reproducing test, one reviewer, merge on call, and a
  mandatory retrospective within a week.
- C: no rule.

Default: A.

If wrong: hotfixes bypass the process silently, or an incident waits on ceremony.

Answer:

**Answered (2026-11-28):** No emergency shape. An urgent code fix is a light-shape change and still goes through CI and the gates. A quick configuration fix outside the change process is out of scope.

**Corrected after the critique (2026-11-28):** an urgent fix takes the shape its surface dictates: light when no flag fires, flagged otherwise. CI and the gates always run.

### Q49. How are ticket hints expressed?

Priority: **P2**.

Why it matters: a ticket that already carries the diagnosis (the areas to modify, the checks
expected, the stages) can pre-fill the card, but only if the tool can find them.

Options:

- A: a typed block in the ticket body (areas, checks, stages, flags) that the tool parses;
  labels as a fallback.
- B: labels only.
- C: free text; the PM reads it.

Default: A.

If wrong: hints that nobody can use, or a ticket format that people avoid.

Answer:
**Answered (2026-11-28):** A typed block in the ticket (areas, checks, stages, flags), with labels still allowed. Later, ticket management may add typed blocks for whatever the tracker lacks.

## Questions opened by the lifecycle guide (2026-11-29)

### Q50. Which returns does the state machine have beyond the two of section 12?

Priority: **P2**.

Why it matters: `12-deterministic-core.md` names two returns, `contract` from any state and
`delivery` from `review` or `gates`. The workflows, the shapes and the guide draw more, and no
file settles two of them: whether a fix after a failed gate is reviewed again, and which state a
gap at `dod` reopens.

Options:

- A: a fix after `gates` returns to `delivery` and then through `review` again, on the delta of
  the fix, because the verdict must stand on the merge candidate; a gap at `dod` reopens the
  state that owns it: `delivery`, `gates`, `review` or `contract`.
- B: a fix after `gates` returns straight to `gates`; a gap at `dod` reopens `delivery` only.

Default: A.

If wrong: under A a gate fix costs a review of the delta; under B a change can merge with code
the reviewer never saw.

Answer:
**Answered (2026-11-29, CEO under delegated authority):** A. A fix after a failed `gates` returns to
`delivery` and then through `review` on the delta of the fix, because the verdict must stand on the
merge candidate; a gap at `dod` reopens the state that owns it: `delivery`, `gates`, `review` or
`contract`. Landed as decision 72; it lands in the tool with T3.

### Q51. Which event kinds does the fold read?

Priority: **P1** (it blocks T1).

Why it matters: the state is a fold over the event log and nothing else. `03-schemas.md` lists
five kinds; on those five alone a fold cannot move from `contract` to `preflight`, or record
that the contract was revised. The worked examples needed more, and the two examples name a
verdict and a contract write by different kinds.

**Noted (2026-11-29):** a classification (`contract classify`, an owner's answer that removes a flag, a
flag the review adds) records `change.classified` and rewrites the `flags` section, a projection of those
events; it raises no revision (`03-schemas.md`). Both worked examples follow it.

Options:

- A: the five of `03-schemas.md`, plus the kinds the capsule already has and the fold needs:
  `capsule.opened`, `commit.landed`, `change.classified` (the confirmed flags and the shape),
  `contract.written` (a revision, by `contract set`, `add` or `revise`) and `phase.transition`
  (by the tool when a guard passes, section 12). `review.verdict` in the examples is
  `round.decision`.
- B: the five only; every transition is derived from the payloads of `gate.run` and `step.done`.

Default: A.

If wrong: under A the log carries events nobody reads; under B a transition is a guess from
payloads, and a replay can disagree with what the tool showed.

Answer:
**Answered (2026-11-29, CEO under delegated authority):** A, with a versioned envelope. The fold
reads ten kinds: the five of `03-schemas.md` plus `capsule.opened`, `commit.landed`,
`change.classified`, `contract.written` and `phase.transition`; `review.verdict` in the examples
is `round.decision`. A classification has its own event and rewrites `flags` as a projection, so
it raises no content revision; every state-affecting write, classification included, therefore
carries the state generation as well as the content revision, under the lock and the idempotency
key. No new taxonomy: a new kind is an envelope version bump, and the schema grows additively
with no destructive migration. Decision 71; the examples are emitted again with this list in T2.

### Q52. Where do the plan's scheduler fields live?

Priority: **P2**.

Why it matters: the plan of today carries fields for the queue, among them `leases`,
`weightClass` and `doneArtifacts`. The Work section of the contract names paths, steps and
`dependsOn` only, so the lease and the cap of #412 lose their declaration when the plan retires.

Options:

- A: the Work section carries them as scheduler fields of a phase, unchanged in name and in
  meaning; T2 moves them with the rest of the plan. They are designed inputs of `DeliveryTier` and
  `LaneLease` in `../primitive-catalogue.md` and of `../parallel-delivery.md`; that is the relation
  section 21 records.
- B: they move out of the stored artifacts into the queue's own state.

Default: A.

**Checked after the merge of #412 (2026-11-29):** the landed plan files carry the scheduler fields under
the names `leases`, `weightClass` and `doneArtifacts`. Default A stands until the owner answers.

If wrong: under A the contract holds fields no reader uses; under B the queue reads a store
that no bundle can show.

Answer:
**Answered (2026-11-29, CEO under delegated authority):** A. `leases`, `weightClass` and
`doneArtifacts` stay scheduler fields of a phase in the Work section, with their names and their
meanings, and T2 moves them with the rest of the plan. The landed plan files carry them under
those names (the check after the merge of #412), and they are the designed inputs of
`DeliveryTier` and `LaneLease`. Decision 72.


## Questions opened by review 1 (2026-11-29)

Q53 to Q68 come from the owner's remarks, assessed in `tmp/review-1-assesment.md` (local);
Q69 to Q73 come from the skim of the other concept documents, recorded in the same assessment.
Each question was applied in the pack as its default until the owner reviewed it on 2026-11-29.
That review closed all of them: eight he answered himself, three he answered in direction with
the mechanism delegated, and the rest are the recorded defaults accepted under delegated
authority (decisions 66 to 76). Each `Answer:` below names which of the three it is.

### Q53. Who mints a change-local identifier?

Priority: ****P1** (it blocks T0)**.

Why it matters: a one-pass write of a whole contract carries about sixty identifiers with references between them. If the tool mints everything, the author needs a label mapping to write a reference before the identifier exists; if the author mints everything, a duplicate or a reused number is caught only by the lint.

Options:

- A: the tool allocates; the author may propose a number, never a prefix; the tool validates, fills and normalizes; the form comes with the next free number filled in
- B: the tool allocates everything; the author writes local labels and the tool returns the mapping with the write
- C: the author writes every identifier and the tool only validates

Default: A.

If wrong: under A an author proposes a number that collides and writes a second time; under B every revision needs the mapping at hand; under C duplicates and reused numbers reach the lint.

Answer:
**Answered (2026-11-29, owner direction, mechanism chosen by the CEO under delegated authority):**
none of the three. The owner questioned the value of an author-proposed number and asked for
creation without an identifier and update with one. Creation carries no durable identifier: the
tool allocates in the same write and returns the identifier. Where two new items of one form or
batch must reference each other before either exists, the author writes one temporary alias,
valid only inside that write, and the tool returns the alias to identifier mapping after
validating the whole write atomically. Update names an existing identifier and never renumbers
it; an unknown or stale identifier fails clearly with the identifiers that exist and the next
allowed command; a retried command with the same idempotency key returns the same allocation. The
prefix and the catalog row derive the kind. A test that already carries its suite's identifier,
and an interface or event item with a code-native name, keep that name: citing an external
identifier is not minting a local one. No alias syntax beyond that one local form. The stored
examples keep their final identifiers, because a stored contract is not a creation input.
Decision 66 supersedes decision 44 in part.

### Q54. Are change-local numbers zero-padded?

Priority: ****P1** (it blocks T0)**.

Why it matters: the catalog's grammar says zero-padded with a width fixed per space; its own row for eight change-local prefixes writes `<PREFIX>-<n>`; the pack had phases and steps padded and nothing else. The register needs one rule.

Options:

- A: two digits in every change-local space (`AC-01`, `RFIND-07`, `PH-01-S02`); a durable register keeps the width of its row (`ADR-0001`); the tool normalizes, so nobody remembers a width
- B: no padding for change-local spaces and the tool sorts numerically; durable registers stay padded; it needs an amendment of the grammar

Default: A.

If wrong: under A an identifier carries a leading zero nobody needed; under B a plain string sort puts `PH-10` before `PH-2` in every log and diff, and two conventions exist.

Answer:
**Answered (2026-11-29, owner):** A, accepted. Decision 45 stands. The owner's reservation is
recorded above and does not change the rule: padding is a convention for sort order, and its cost
is nil when the tool writes the numbers.

### Q55. How is a nested item identified?

Priority: ****P1** (it blocks T0)**.

Why it matters: a step exists only inside a phase. The pack wrote `PH-01_S02`, which reads as two identifiers joined by two different separators. The catalog's grammar allows exactly one hyphen, and its own rows already use a hyphenated scope segment (`TC-SCAN-006`, `SPEC-AUTH-01`).

Options:

- A: scoped identifiers with hyphens, as catalog rule R12: the segments after the prefix narrow the scope from outer to inner; a step is `PH-01-S02`; a grouping word is not an item; a scoped identifier is cited in full; code never parses it
- B: keep `PH-01_S02` and add one rule that the underscore nests
- C: a second prefix for steps, with the phase as a field

Default: A.

If wrong: under A every reader learns one rule for every nested identifier; under B two separators carry a nesting-like meaning; under C the step prefix differs from `PH-` by one character or is long.

Answer:
**Answered (2026-11-29, owner):** the catalog rules, A. Scoped identifiers with hyphens under rule
R12, as the catalog now states; the catalog is extended in this round. Decision 46.

### Q56. Are the catalog's changes accepted?

Priority: ****P1** (it blocks T0)**.

Why it matters: the catalog is adopted by reference in ODR-0002 (proposed). This round adds six rows, rule R12, the width statement, the rule for tests cited by name, a note on prefixes in live use without a row, and a subsection on change-local identifiers under the structured change artifacts.

Options:

- A: accept the catalog as extended in this round
- B: accept the rows only: the grammar keeps exactly one hyphen and steps take option B of Q55

Default: A.

If wrong: under A the grammar generalizes what practice already does; under B the catalog keeps contradicting its own rows.

Answer:
**Answered (2026-11-29, owner):** A, extend the catalog and the grammar as this round does: six
rows, rule R12, the width statement, the test rule, and the two legacy rows of Q68. Decision 47.

### Q57. Is the index of a change's identifiers a projection or a file?

Priority: ****P2****.

Why it matters: the owner asked for an index of the identifiers that are local to the change and fully managed by it, and for the source of each. A stored index is a second copy of what the sections and the event log already hold.

Options:

- A: a projection: `contract ids <ref>` prints every identifier with its kind, status, home and the revision that minted it; the home is the allocator the catalog names
- B: a stored index in the change folder, rewritten by every write

Default: A.

If wrong: under A a reader without the tool reads the contract itself; under B the index can drift from the sections.

Answer:
**Answered (2026-11-29, owner):** A, the projection. `contract ids <ref>` prints the identifiers;
nothing is stored twice. Decision 48.

### Q58. Are the renamed fields accepted?

Priority: ****P1** (it blocks T0)**.

Why it matters: the owner found `slots` misleading and asked for names that explain themselves without the documentation. Decision 49 holds the table: sixteen renames and six names kept with a reason.

Options:

- A: accept every rename of decision 49
- B: accept some and name the ones to revert; each is one scripted pass

Default: A.

If wrong: under A a name the owner dislikes stays until he names it; under B a reverted name returns the ambiguity the table lists.

Answer:
**Answered (2026-11-29, owner):** A, every rename of decision 49 accepted. Decision 49 stands as
the table above records it.

### Q59. Who may accept a material finding?

Priority: ****P2****.

Why it matters: the definition of done now requires every finding to be `closed`, `withdrawn` or `accepted`. An acceptance is a waiver of a finding, and who may give it decides what can merge.

Options:

- A: the PM accepts a useful or cosmetic finding with a reason and an expiry; a material finding only the CEO; never the agent that raised the finding or the agent that should fix it
- B: the PM accepts any finding
- C: no acceptance: every material finding is fixed or the change stops

Default: A.

If wrong: under A the CEO is asked for each accepted material finding; under B a change can merge with a material finding waived by the agent that runs it; under C a disputed finding has no exit but a stop.

Answer:
**Answered (2026-11-29, owner, conditional on the CEO agent advancing delivery autonomously):**
A, with the authority named. The PM accepts a useful or cosmetic finding; the CEO may accept a
material one with a reason, an expiry and an auditable record of the authority exercised; never
the agent that raised it and never the agent that should fix it. No human wait is added because
the decider is the CEO agent. An acceptance is not a pass: it turns no check green, closes no
gate, and does not reach the owner-only gates of Q71 or waive reviewer independence. Decision 70
completes decision 50.

### Q60. Does the batch transaction ship in T3?

Priority: ****P2****.

Why it matters: ten findings and a remediation step are otherwise eleven commands and eleven commits, or one shell script that applies six of them and stops.

Options:

- A: list inputs in T2 and T3, and `state apply` in T3
- B: list inputs only; `state apply` is parked
- C: both parked; agents chain independent commands in one shell call

Default: A.

If wrong: under A the write transaction carries a list, which is a little more tool; under B a multi-artifact operation is never atomic.

Answer:
**Answered (2026-11-29, CEO under delegated authority):** A. List inputs in T2 and T3, and
`state apply` in T3; ten findings and a remediation step are one transaction, one commit and one
event per operation. Decision 51.

### Q61. How does a plain pull-request comment become a finding?

Priority: ****P2****.

Why it matters: a reviewer files typed findings through the tool. A person or a bot commenting on the pull request writes prose, and the definition of done sees only typed findings.

Options:

- A: the PM adds it as a finding with `review finding add`, so the definition of done sees it
- B: a typed block in a comment, which the tool imports
- C: comments stay outside the log

Default: A.

If wrong: under A a comment the PM does not read is lost to the definition of done; under B the tool parses prose on a platform; under C a human remark carries no weight.

Answer:
**Answered (2026-11-29, CEO under delegated authority):** A. The PM records the comment as a
finding with `review finding add`, so the definition of done sees it; the tool never parses prose
on a platform. Decision 76 records it; decision 52 said the pack was silent.

### Q62. What is the conflict command called?

Priority: ****P2****.

Why it matters: the owner's first wording was `changes-overlap-report`; the experiments wrote `plan conflicts`; the naming audit admits no `change` family, so the command takes the family that owns its object.

Options:

- A: `contract conflicts <ref> <ref>`
- B: `changes overlap <ref> <ref>`
- C: another name

Default: A.

If wrong: a name only; both are one word away in the command table.

Answer:
**Answered (2026-11-29, CEO under delegated authority):** A, `contract conflicts <ref> <ref>`, in
the family that owns the object it compares. Decision 53.

### Q63. May a phase name its executor?

Priority: ****P2****.

Why it matters: the coder runs every step today and the other roles attach as add-ons. A large documentation update, or a set of acceptance tests, is work big enough to be a phase of its own, run by the role that owns it.

Options:

- A: add-ons by default, and an optional `executor` on a phase (`coder`, `doc-syncer`, `acceptance-author`) for work big enough to be a phase
- B: add-ons only; no executor field
- C: every phase names its executor

Default: A.

If wrong: under A one optional field needs a bundle contract per allowed role; under B a big documentation update is a coder step that delegates; under C every phase carries a field that is `coder` most of the time.

Answer:
**Answered (2026-11-29, CEO under delegated authority):** A, an optional `executor` on a phase, for
a role that already has a bundle contract. Decision 55.

### Q64. Are the deferrals accepted?

Priority: ****P2****.

Why it matters: the owner asked whether the design is over-engineered. Three things leave the first slices: `contextFor`, the per-role include and exclude map of a phase, which returns when the bundle fetch rate shows a need; the separate `contract form` command, folded into `contract set`; and the second reviewer seat in round one, kept only for `security`.

Options:

- A: accept the three
- B: keep `contextFor` from the start
- C: keep the second seat for every flag that names a competence

Default: A.

If wrong: under A a bundle may serve a section a role never needed, which the bundle fetch rate will show; under B the author maintains a map before any measurement asks for it.

Answer:
**Answered (2026-11-29, CEO under delegated authority):** A, the three deferrals accepted.
Decision 56.

### Q65. The evidence vault: where, for how long, and what ships in T5?

Priority: ****P2** (the numbers block T5)**.

Why it matters: the pack said a host-local store and not where; inside the worktree it dies with the worktree. The numbers are proposals, labelled as such.

Options:

- A: a host-level vault under Jaiship's state directory, keyed by repository, change and content hash; T5 ships `put`, `show`, `get`, `list` and `keep`; proposals: a default time to live of 90 days after closeout, a cap of 10 MB per body and of 200 MB per change; archive and unpack, export, and video are a later ticket (T8)
- B: the same design with other numbers
- C: the vault inside the repository's main checkout

Default: A.

If wrong: under A evidence outlives a clone the owner removes, at the price of a host-level directory; under C a lane writes into a checkout it does not own and the evidence dies with the clone.

Answer:
**Answered (2026-11-29, owner):** A, and the numbers accepted: a body is kept 90 days after
closeout by default, at most 10 MB per body and 200 MB per change, and `evidence keep` pins a
reference past the time to live. The limits never fail silently: a body over a cap is refused with
its size and the cap, a body past its time to live is reported absent, and an obligation whose
body is unavailable is never shown green. Decision 68 completes decision 57.

### Q66. What does the pilot gate after T4 measure, and when does it stop?

Priority: ****P2****.

Why it matters: no change has run under the design; the examples show sizes, not measured tokens. The numbers are proposals, labelled as such.

Options:

- A: three real changes per shape after T4; measured against the medians of the delivery study: tokens per change, turns per change and the bundle fetch rate; proposed stop rule: simplify before T5 if a light change needs more turns than today's lite path, or tokens per change do not fall by a third
- B: other numbers
- C: no gate

Default: A.

If wrong: under A a wrong design is caught after three changes per shape; under C it is caught when the cost shows in the measurement log, after the structure is built.

Answer:
**Answered (2026-11-29, owner):** A, accepted. Three real changes per shape after T4, measured on
tokens per change, turns per change and the bundle fetch rate against the medians of the delivery
study. The stop rule: simplify before T5 when a light change needs more turns than today's lite
path, or when tokens per change do not fall by a third. A failed gate triggers a bounded
simplification or fix inside the pack, never a waived check and never another broad design review.
Decision 69 completes decision 58.

### Q67. How is a test that already has a name cited?

Priority: ****P1** (it blocks T0)**.

Why it matters: `TC-` carries three meanings: a change-local case, a suite's own identifier such as `TC-SCAN-006`, and a third identifier the contract would mint for a test that already has one.

Options:

- A: cited by its own identifier, verbatim; a change-local `TC-<nn>` is minted only for a test without one
- B: the contract always mints `TC-<nn>` and records the suite's name beside it

Default: A.

If wrong: under A one test has one name; under B every cited test carries two identifiers and the reader learns which one to use where.

Answer:
**Answered (2026-11-29, CEO under delegated authority):** A, cited by its own identifier, verbatim;
a change-local `TC-<nn>` is minted only for a test without one. Decision 47.

### Q68. Catalog housekeeping: prefixes in live use without a row

Priority: ****P2****.

Why it matters: ODR-0002 records `C-`, `NFR-` and `F-` in live use in change folders. The catalog has no row for the first two; `F-` has one letter where the grammar asks for two to five; `CEO-D-` is a registered prefix that contains a hyphen.

Options:

- A: register `C-` and `NFR-` with their meanings; keep a one-letter prefix for live identifiers only, never for a new space; read `CEO-D-` as the prefix `CEO-` with the scope segment `D`
- B: rename the one-letter prefixes, which touches live identifiers

Default: A.

If wrong: under A the catalog documents practice as it is; under B every live `F-` and `C-` identifier is rewritten.

Answer:
**Answered (2026-11-29, CEO under delegated authority, from live evidence):** A, on evidence and
without a guessed meaning. `C-` is a constraint: `chg-GH-47-plan.md` writes `C-1` to `C-3`, and a
decision record writes `C-6`. `NFR-` is a non-functional requirement: `chg-GH-26-spec.md` writes
`NFR-1` to `NFR-5`, and the anchors in `doc/spec/nonfunctional.md` (`NFR-TOOL-001`) are scoped
identifiers under rule R12, cited and never minted. Both are registered as change-local rows. A
one-letter prefix stays for live identifiers only and no new space takes one; no live identifier
is renumbered. `CEO-D-` reads as the prefix `CEO-` with the scope segment `D`. T0 carries the
discovery as an acceptance task: for every prefix in live use, the evidence that establishes its
meaning, and where none exists, the prefix is grandfathered with no semantics assigned. Decision 73.

### Q69. Do the command names follow the mapping of decision 59?

Priority: ****P1** (it blocks T2)**.

Why it matters: the naming audit (ODR-0003, C-1 to C-4, not negotiable) gives each command one meaning, joins new commands to an existing family where one fits, and never reuses a domain noun as a narrower command. The pack had a `change` family, a `pm` family, a `handover` command beside `dispatch handover`, and `pm brief` beside the `brief` family. The same audit names the explicit reference `--ref`, where decision 2.2 wrote `--change`.

Options:

- A: the mapping of decision 59: the `change` commands join `contract`, `state` and `spend`; `handover draft` is `step handover`; the PM's items join `blockers`, `brief` and a new `decisions` family; `pm next` goes, because what to do next is `workflow next` and a note to act is a decision or a question
- B: the same direction with other names; name them
- C: keep `pm next` as a family of its own

Default: A.

If wrong: under A a name the owner dislikes stays until he names it; under C two families carry the PM's working state.

Answer:
**Answered (2026-11-29, owner direction, names chosen by the CEO under delegated authority):** A,
with two narrow corrections recorded in decision 74. The mapping stands; names favour the families
that already exist; one vocabulary; no synonym alias; no redesign for taste. Verbs, flags and
output conventions match the family a command joins; a reviewer outside a lane names its change
with `--ref`; every failure is typed with an executable next action. `step done`, `step reopen` and
`step handover` are the three verbs of the `step` family, and `workflow reopen <ref> <state>
--reason <ref>` accepts a `RFIND-` or a `VFACT-` reference, because a gap at `dod` can be a missing
fact rather than a finding.

### Q70. What is the lifecycle level called, and which family manages it?

Priority: ****P2****.

Why it matters: the locked `phase` family manages the lifecycle phases, and a rename of a locked name needs a superseding decision record and a code change (ODR-0003 C-6). The pack calls the lifecycle levels states and the Work-section units phases (`PH-`), and had the `phase` family take a state. The primitive catalogue's rule is one word per thing.

Options:

- A: the lifecycle levels are states; the Work section keeps phases and `PH-`; the `workflow` family (`status`, `next`, `reopen`) takes the lifecycle commands in T3, through a superseding decision record and a code change
- B: the lifecycle levels stay phases and the `phase` family keeps its meaning; the Work-section units take a new name and a new prefix
- C: keep the `phase` family taking a state

Default: A.

If wrong: under A one ticket carries a rename with its decision record; under B the identifier prefix of the Work section changes after it was just registered; under C one word names two things.

Answer:
**Answered (2026-11-29, CEO under delegated authority):** A. The lifecycle levels are states, the
Work section keeps phases and `PH-`, and the `workflow` family takes `status`, `next` and `reopen`
in T3. `phase` is a locked name, so T3 carries the superseding decision record and the code change
that ODR-0003 C-6 requires; until both land, no document claims the current family was renamed.
Decision 60.

### Q71. Which flags may the PM remove, and what needs the owner?

Priority: ****P2** (it blocks T4)**.

Why it matters: the autonomy model says an agent cannot lower the requirements of its verifiers, and that secrets, data deletion, publishing and payments are a standing human gate. The pack let the PM remove any tool-proposed flag with a reason, tune a role's mandatory set from fetch counts, and report a change to a CI workflow only to the reviewer.

Options:

- A: the PM removes `contract`, `environment-bound`, `first-of-a-kind` and `thin-coverage` only with a verified fact; `security`, `data`, `irreversible` and `protected-path` are removed only by the owner; a de-escalation on a flagged surface is the owner's; `irreversible` is derived by rule from the R4 list and the owner signs; a secret, a deletion or a CI workflow on a watchlist is an owner gate with no default; a change to a mandatory set is a proposal that lands as a reviewed change
- B: the PM may remove any flag with a recorded reason, as the pack had it
- C: every removed flag goes to the owner

Default: A.

If wrong: under A the owner is asked for four flags and for R4 surfaces; under B an agent lowers its own verifiers; under C the owner is asked for every false positive.

Answer:
**Answered (2026-11-29, owner):** A, accepted. Four flags the PM may remove with a verified fact,
four that only the owner removes, a de-escalation on a flagged surface is the owner's,
`irreversible` is derived by rule and signed, a watchlist hit is an owner gate with no default,
and a mandatory set changes only as a reviewed change. Decision 61.

### Q72. Is the evidence vault written under an independent collector identity?

Priority: ****P2** (it blocks T5)**.

Why it matters: `retrospectives.md` puts the evidence plane outside the write authority of the delivery agents, under a GET-only collector with its own identity. The pack's event log and evidence store are written by the tool that ran the delivery.

Options:

- A: the vault is written by the tool inside the lane, as the pack has it, and every record carries its trust level: the tool's own record is trusted for state and replay, a body is trusted through its content hash, and the independent collector of `retrospectives.md` reads the vault and is not built here
- B: the vault is written under the collector identity from the start

Default: A.

If wrong: under A a retrospective trusts the delivery tool's own record until the collector exists; under B T5 grows by a collector identity.

Answer:
**Answered (2026-11-29, owner direction, mechanism chosen by the CEO under delegated authority):**
A, with the identity made stronger than "the change folder". The store is a host-level directory
under the configured state root, beside the harness telemetry, never inside a worktree or a
checkout. A record is keyed by a stable repository identity, a qualified change identity
(repository identity plus change reference), an attempt or run identity, and the content hash of
its body; a re-run is a new attempt beside the earlier one, never an overwrite. The branch and the
ref are metadata, never primary identity, so the record survives a rename, a rebase, a deleted
worktree and a repeated attempt. Every record names its producer, the commit and tree it ran
against and an environment fingerprint. The hash proves the bytes and their integrity, never that
an observation is correct or a test is right. A record carries one of three trust levels: claimed,
tool-observed, independently verified. The independent collector stays deferred; T5 ships without
it. Decision 67 amends decisions 57 and 63.

### Q73. May the pack annotate the other concept documents?

Priority: ****P2****.

Why it matters: the skim of the 25 other concepts found statements the pack supersedes (the per-change artifact set, the eleven phases, the tiers, PM notes as mechanical state, one model call per commit). Each of those documents has its own owner.

Options:

- A: the pack lists every superseded statement in its relations table (section 21) and leaves the documents to their owners, except the three registries that go stale: the primitive catalogue rows, the command registry families and the concepts index, which this round updates
- B: annotate every superseded statement inline in the other documents

Default: A.

If wrong: under A a reader of the other concepts meets a stale statement until its owner annotates it; under B this round edits seven documents outside its brief.

Answer:
**Answered (2026-11-29, CEO under delegated authority):** A. The pack lists every superseded
statement in its relations table and leaves the other documents to their owners, and this round
updates the three registries that go stale. Decision 64.

