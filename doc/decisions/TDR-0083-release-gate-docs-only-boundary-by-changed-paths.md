---
id: TDR-0083
decision_type: tdr
status: Proposed
created: 2026-12-02
decision_date: null
last_updated: 2026-12-02
summary: "GH-423 settles the boundary the repository release gate enforces and the mechanism that enforces it. D1 BOUNDARY: the gate classifies a delivery by its changed paths, never by the presence of a changeset; an exhaustive allowlist of five documentation-only classes (doc/**; the top-level README.md, AGENTS.md and CLAUDE.md; .ai/memory/**; .changeset/**; packages/testkit/**) exempts a path from a changeset, every unlisted path requires one, an unknown path is release-affecting, a deletion is classified at its deleted path and a rename contributes both endpoints; the line is describes versus directs, and the default of changeset required is the safe direction because a false documentation-only pass ships unnoticed while a false requirement is one visible, cheap, reviewable correction. D2 ONE CORE: the release suite and a new fast pre-check consume one classification core and one base anchor (the merge base of the configured base and HEAD), so the two surfaces cannot disagree about what a documentation-only delivery is. D3 VERDICT: the pre-check answers 0 satisfied, 1 missing-changeset or 2 cannot-classify, cannot-classify is never a pass, the message is bounded (at most ten paths, at most 2 KiB) and names the remedy, and the pre-check validates presence only, never the changeset's shape. D4 WIRING AND ORDER: the pre-check runs ahead of the battery on two surfaces, the battery runner's pre-spawn seam and a step in the aggregate check chain, so a missing changeset spawns no test process and the ~28-minute battery is never spent on it; the battery's own verdict is unchanged; and the lifecycle surfaces a lane reads state that a delivery adds its changeset before its first gate run. The change adds no dependency, no CI job, no bypass flag and no edit to any pre-existing changeset; TDR-0081 stays the record for the battery's duration report and affected selection."
owners: ["Juliusz Ćwiąkalski"]
service: "the repository release-integrity gate: the release suite's exactly-one-changeset rule, the fast changeset pre-check, and the gate battery that runs before the aggregate check completes"
decision_scope: repo
review_date: null
business_impact: "A delivery whose release-affecting edits lie outside packages/ can no longer reach a release without a changeset, so the lockstep release note describes every delivery that shipped; a lane learns a missing changeset in under a second instead of after a full battery run (25 to 33 minutes per run on the lane that reported it, four runs on that lane)."
customer_impact: "A developer or lane that forgets the changeset reads its name, the count, a bounded list of the offending paths and the remedy before any test starts; a documentation-only delivery, a testkit-only one included, is asked for nothing."
classification:
  domains: [release, gate-integrity, testing, build-tooling, developer-experience]
  archetype: policy
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: medium
  urgency: medium
  uncertainty: low
  blast_radius: local
  recurrence: recurring
governance:
  driver: "@pm (the GH-423 delivery session: the specification resolves the boundary as DEC-1 and routes this record to @decision-advisor as DEC-6)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-423 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@decision-advisor (this record, drafted from the release suite, the changesets authority, the gate chain and the delivered battery runner, each read on 2026-12-02)"
    - "@spec-writer (GH-423 specification v1.1: F-1 to F-6, DM-1 to DM-4, NFR-1 to NFR-10, RSK-1 to RSK-9, A-1 to A-8, DEC-1 to DEC-6, AC-F1-1 to AC-F5-1)"
    - "@test-plan-writer (GH-423 test plan v1.2: TC-CHGSET-001 to 080, TR-1 to TR-5, TA-1 to TA-8)"
    - "@plan-writer (the GH-423 plan v1.0: eight phases, the phase-1 declaration of this record, placement notes N1 to N5)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-423 pull-request review)"
  performers:
    - "@coder (the classification core and its boundary suite, the pre-check entry, the release suite's adoption, the two wiring points, the re-pins of the six aggregate assertion groups across five suites)"
    - "@toolsmith (the .opencode lifecycle guidance, with the generated plugin regenerated in the same change)"
    - "@doc-syncer (the phase-7 reconciliation of the release-suite, gate, lifecycle and agent pages and the glossary)"
    - "@committer (this record and its index row, through the commit primitive)"
  informed:
    - "Developers and lanes running pnpm test or pnpm check in this repository"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, critic, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A new top-level repository area is proposed that fits none of the five documentation-only classes and is not release-affecting on the describes-versus-directs line. The class table is a contract (spec DM-1), so the area is placed by a reviewed edit of the table with a positive fixture, never by widening a class until it swallows the area."
  - "The boundary is proposed to become per-repository configuration, or a bypass flag is proposed (a skip, force or no-verify switch, or any override that omits the pre-check). The boundary is a contract and not configuration, and the gate deliberately carries no quiet bypass (spec section 21); either proposal is a new decision."
  - "The branch-diff assertion is proposed to move out of the release suite into a pull-request-time gate, as the testing rule's preference for tree invariants over moving-base diffs suggests (spec A-5, OQ-2). The suite keeps its gate-time role here on purpose, and re-homing it re-decides where the suite's five guarantees run."
  - "The pre-check's latency regresses past 1 000 ms on the reference host (one warm-up, then three timed samples, the median and every sample under the bound). The bound is the contract; the remedy is the mechanism or the host, never a widened bound (RSK-1)."
  - "A changeset-shape rule (the five packages, the minor levels, the non-empty body) is proposed to move into the pre-check. The presence rule and the shape rule are split on purpose so the two surfaces do not duplicate a contract (F-2, F-5); moving one re-decides that split."
  - "The CI job topology changes so that ts-test or ts-aggregate no longer fetches origin main-tools before it runs. The pre-check answers cannot-classify at exit 2 on a host with no reachable base (RSK-8), so a cleanup that drops the fetch turns every CI lane into exit 2."
  - "packages/testkit becomes publishable, joins the changesets fixed group, or leaves the private-package flags of .changeset/config.json. DOC-5 rests on testkit's exclusion from release (A-7, ADR-0009 C-1); a publishable testkit is release-affecting."
links:
  related_changes: ["GH-423", "GH-424"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/changes/2026-12/2026-12-02--GH-423--release-gate-docs-only/chg-GH-423-spec.md"
    - "doc/spec/features/feature-privacy-guard.md"
    - "doc/spec/features/feature-quality-gates-and-pr.md"
    - "doc/spec/features/feature-delivery-lifecycle.md"
  contracts: []
  diagrams: []
  decisions: ["ADR-0009", "TDR-0081"]
  experiments: []
  metrics: []
  roadmap_items: ["M4-S52"]
---

# TDR-0083: The Release Gate Classifies a Delivery by Its Changed Paths: An Exhaustive Documentation-Only Allowlist of Five Classes With Every Unlisted Path Requiring a Changeset, One Shared Classification Core, a Three-Way Pre-Check Whose `cannot-classify` Is Never a Pass, and the Changeset-Before-the-First-Gate-Run Rule

> **Traceability.** GH-423 specification v1.1 §15: **DEC-1** (the documentation-only boundary, this record's mandate together with DEC-6), **DEC-2** (one classification core and one base anchor), **DEC-3** (the three-way verdict, `cannot-classify` never a pass), **DEC-4** (the two wiring points), **DEC-5** (the lifecycle surfaces), **DEC-6** (this record); §5 F-1 to F-6; §8.3 DM-1 to DM-4; §9 NFR-1 to NFR-10; §11 RSK-1 to RSK-9; §12 A-1 to A-8; §14 OQ-2 (deferred); §17 AC-F1-1 to AC-F5-1. [TDR-0081](TDR-0081-gate-battery-duration-and-affected-selection.md) is the neighbouring gate-battery record; it is not superseded and no clause of it moves. The specification's DEC-1 stays the resolution the change is judged against; this record carries the durable policy and its consequences.

## Context

The repository's release-integrity suite is `tests/checks/privacy-release.test.ts`. Its TC-RELEASE-001 block (lines 133 to 227) derives the changeset a delivery adds against the base branch and runs two arms. The **escape arm** (lines 136 to 147) is taken when no changeset was added: it diffs `packages/` against the base, removes `packages/testkit/`, and asserts the remainder is empty (`expect(publishable).toEqual([])`, line 145). The comment at lines 137 and 138 states the intent: docs-only deliveries change no publishable surface and legitimately ship no changeset, and anything touching a publishable path must ship one. The **changeset arm** (lines 148 to 166) requires exactly one added changeset, no pre-existing changeset modified or deleted, and every pre-existing changeset byte-identical; lines 168 to 218 validate the added changeset's five-package minor shape and its mutation probes (all read 2026-12-02).

The escape infers a documentation-only delivery from the *absence* of an added changeset and then proves only that `packages/` is untouched. Three consequences follow, and the first is the defect.

- **The inference is wrong in the dangerous direction.** A delivery that edits release-affecting surface and has not committed its changeset at gate time is indistinguishable from a documentation-only delivery, so it is failed by the escape meant to permit documentation-only work: an assertion that names a list of paths and no cause, which a reader must reverse-engineer into "the changeset is missing".
- **The failure is discovered at maximum cost.** The assertion lives inside the gate battery, the ~28-minute test step of the `check` chain (27.8 minutes measured for TDR-0081; 25 to 33 minutes per run reported on the lane that hit it, four runs on that lane).
- **The escape's notion of publishable is narrower than the release it guards.** It watches `packages/` minus testkit only. A delivery that changes `scripts/`, `tools/`, the `.opencode/**` agent and command definitions, the generated `.ados-claude/**` plugin, `.ai/rules/**`, `tests/**`, or root build and CI configuration changes what the product executes, and delivered practice ships a changeset for such work (the GH-424 changeset accompanies a gate-tooling change), yet under the current escape that delivery passes with no changeset at all.

The changesets authority is `.changeset/config.json`: one `fixed` group of the five publishables (`@delivery-os/core`, `@delivery-os/adapters`, `@delivery-os/cli`, `@delivery-os/mcp`, `@delivery-os/opencode`), `baseBranch: main-tools`, and `privatePackages: {version: false, tag: false}`; `scripts/checks/changesets-group.ts` validates the group, the testkit exclusion and the private-package flags. [ADR-0009](ADR-0009-release-model-v1.md) locks that release unit and says nothing about which deliveries carry a changeset.

The gate is reached through `package.json`: `check` chains sixteen steps with `pnpm test` fourth; `test` is the battery runner `bun run scripts/gate/battery-durations.ts run`, with `pretest: pnpm build`; the runner already refuses before its single test spawn through documented pre-spawn failures that exit 2 (`PRE_SPAWN_FAILURE_EXIT_CODE`). CI's `ts-test` job runs `pnpm test` and `ts-aggregate` runs `pnpm check`, and both first run `git fetch --no-tags origin main-tools` (`.github/workflows/ci.yml`).

On the lifecycle side, no current-truth page, agent prompt or command tells a lane to add its changeset before its first gate run; the only statement of that order is one sentence in TDR-0077's implementation plan (line 509: "The change's changeset exists before any gate run"), which is not a surface a lane reads. The testing rule (`.ai/rules/testing-strategy.md`, lines 92 and 93) forbids a permanent suite from asserting a diff against a moving base and places branch-diff shape checks at pull-request-time gates; the release suite is the delivered exception, and the specification records the tension as assumption A-5 rather than resolving it here.

A record is needed because the boundary sets what every future delivery must ship, because three ways of stating that boundary look interchangeable and are not, and because the change alters what a gate fails on. The specification resolves the boundary (DEC-1) and requests this record (DEC-6); the record is authored at the delivery-planning phase under the identifier re-read from the index.

## Problem Framing (Clarified)

**The decision question.** What is a documentation-only delivery, where is that stated once, and how does a lane learn that a changeset is missing before the battery starts rather than after it ends?

**Root cause versus symptom.** The symptom is a misleading failure after a ~28-minute battery run. The cause is that the gate asks two questions in the wrong order: "was a changeset added?" and then "did `packages/` change?". The question that decides a release is a different one: "did release-affecting surface change?". Five whys on "the lane was failed by the docs-only escape": the escape fired because no changeset was added; no changeset was added because the lane had not reached that step; the gate could not tell that state apart from a documentation-only delivery because it infers documentation-only from absence; it infers from absence because the proof it demands is only that `packages/` is untouched; and that proof is narrow because the escape was written against the publishable directory, not against what the product executes. The change replaces the inference with a classification of the diff.

**Three questions are tangled together and this record separates them.**

1. **The boundary.** Which changed paths exempt a delivery from a changeset? Every other path requires one, and the default direction decides which error the gate can make.
2. **The mechanism.** Where is the boundary stated, and which surface checks presence and which checks shape? Two implementations of one rule drift; one rule with two homes drifts the same way.
3. **The moment.** When does a lane learn the cause: after the battery, or before it starts?

**Facts and assumptions.** Every load-bearing fact above was read from the repository on 2026-12-02 and is restated with its source under Evidence. The assumptions the decision rests on are the specification's A-1 (the configured base resolves locally at pre-check time), A-2 (the battery runner owns the single test spawn of the aggregate's test step), A-4 (the reference host is representative for the latency bound) and A-7 (testkit stays private and excluded from release).

**Deliberately out of scope, so the boundary is reviewable (spec §4.2, §7.2).** The changesets fixed group, its membership and the minor-level policy (ADR-0009); GH-424's duration report and affected-file selection (TDR-0081); CI job topology beyond a step riding the existing aggregate invocation; any new dependency or lockfile change; a changeset-shape validator inside the pre-check; a configurable, per-repository boundary or a general release-policy engine; a pull-request-time home for the branch-diff assertion (OQ-2, deferred); and any decision role for the neutral runner agent.

## Constraints (Hard Requirements)

### C-1: The gate classifies by changed paths, and errs only toward requiring a changeset

- **Statement:** A delivery with at least one release-affecting path and no added changeset is never classified documentation-only, for any path the rule does not recognise; and a delivery whose every changed path is inside a declared documentation-only class is never required to add one, testkit-only and `.changeset`-only deliveries included. A deletion is one changed path at the deleted path and classifies like any other; a rename contributes both endpoints.
- **Source:** AC (spec F-1, G-1, NFR-4, NFR-5, AC-F1-1 to AC-F1-5).
- **Verification:** test (the boundary table over every class, an unknown-path case, prefix lookalikes, deletion and rename cases, and mutation probes over the classifier) and code review of the class table.
- **Negotiable:** no

### C-2: The boundary is stated once, over one base anchor

- **Statement:** The release suite and the pre-check consume one classification core and one base anchor, the merge base of the configured base branch and `HEAD`; no second statement of the class table and no second hard-coded base reference exists.
- **Source:** AC (spec G-5, DM-1, DM-4, DEC-2).
- **Verification:** test (both surfaces render the same classification words and resolve the base through the one shared export) and code review.
- **Negotiable:** no

### C-3: A missing changeset is named and fails before any battery start, on both surfaces

- **Statement:** When release-affecting surface changed and no changeset was added, the pre-check exits non-zero with a bounded message naming the missing changeset, the count and a bounded list of release-affecting paths, and the remedy, in under one second on the reference host; and the test process is spawned zero times, whether the lane reaches the battery through `pnpm test` or through the aggregate `check` chain.
- **Source:** AC (spec F-2, F-3, G-2, G-3, NFR-1, NFR-3, NFR-6, AC-F1-1, AC-F3-1, AC-F3-2).
- **Verification:** test (the latency case: one warm-up, three timed samples, the median and every sample under 1 000 ms, all three recorded; the zero-spawn cases on both surfaces) and demonstration (a live run on a missing-changeset fixture).
- **Negotiable:** no

### C-4: `cannot-classify` is never a pass

- **Statement:** When the base cannot be resolved, the path is not a repository, or the invocation is malformed, the pre-check exits 2 with a message naming the precondition and one remedy, and the verdict is never rendered as satisfied; the battery does not start.
- **Source:** AC (spec DEC-3, AC-F2-4) and the repository's established convention for a gate that cannot verify (the pre-PR range lint's `ERROR` at exit 2).
- **Verification:** test (each cannot-classify arm asserts exit 2 and the absence of `satisfied`).
- **Negotiable:** no

### C-5: The division of responsibility between presence and shape is preserved

- **Statement:** The pre-check validates the presence of an added changeset and nothing about its shape. The release suite keeps, unchanged, the exactly-one rule, the no-modification and no-deletion rule, the five-package minor shape, the non-empty body and the byte-identity of every pre-existing changeset.
- **Source:** AC (spec F-2, F-5, NG-2, NFR-10, §7.2).
- **Verification:** test (a wrong-shaped, a second, and a modified or deleted changeset each fail the suite by reason while the pre-check stays satisfied; `.changeset/install-lifecycle-minor.md` byte-identical) and code review (no delivered assertion deleted, loosened or skipped).
- **Negotiable:** no

### C-6: The battery's verdict and cost are unchanged when the precondition is satisfied

- **Statement:** A satisfied pre-check adds no second test execution; exactly one test process is spawned; a green battery stays green and a red one red, with the same exit codes.
- **Source:** AC (spec F-3, NFR-7, AC-F3-3).
- **Verification:** test (the runner's satisfied arm with a green and a red child; the delivered runner cases green without edits).
- **Negotiable:** no

### C-7: The lifecycle states the order before the first gate run

- **Statement:** The delivery-phase agent prompt, the plan-execution command, the gate commands and the human lifecycle guide each state that a delivery adds its changeset before its first gate run, and the generated plugin carries the same instruction as its source.
- **Source:** AC (spec F-4, G-4, NFR-9, AC-F4-1).
- **Verification:** test (the conformance pins on the four sources, the guide's delivery-phase block and the four generated counterparts; removing the phrase from a copy fails by name).
- **Negotiable:** no

### C-8: Local reads only, no bypass, no dependency, no topology change

- **Statement:** The pre-check performs no build, spawns no test runner, reads no network, writes no file, and reads only bounded local git metadata and path strings, never a file's body. No flag skips it. No dependency or lockfile byte changes. No CI job is added, removed, renamed or reordered.
- **Source:** AC (spec NG-4, NG-5, NFR-2, NFR-8, §21).
- **Verification:** code review and test (the recorder over the child's process tree; the import scan; the manifest and lockfile pins; the job-set assertion).
- **Negotiable:** no

**Table stakes, acknowledged once.** `pnpm check` remains the single aggregate entry point; the five named checks keep their names and relative order; no alternate aggregate name is added; no prompt-required product command, contract or schema appears; the changesets fixed group and its membership are unchanged; and lint, format, typecheck and boundary behaviour are untouched.

## Decision Drivers

**Technical drivers (ranked):**

1. **No false documentation-only pass.** The gate's error in the dangerous direction is a release-affecting delivery that reaches a release with no changeset, unnoticed.
2. **No false failure on a documentation-only delivery.** A gate that asks for release notes it does not need erodes trust as surely as one that lets surface slip through.
3. **One statement of the boundary.** Two implementations of one rule drift; the first class added to one and not the other makes the surfaces disagree.
4. **Fail toward the stricter outcome when the gate cannot decide.** An unknown path requires a changeset; an unresolvable base is not a pass.

**Operational drivers:**

5. **Learn the cause before the cost.** The ~28-minute battery is spent only by deliveries that can pass the precondition.
6. **Low cognitive load for one developer and AI lanes.** Five classes, one line to remember, one vocabulary on both surfaces, one message that names the remedy, no new flag.
7. **The battery's verdict and cost are untouched** when the precondition is satisfied.

**Business driver:**

8. **A complete release note.** Every release-affecting delivery carries a changeset, so the lockstep release's notes describe what actually shipped, wherever in the repository it was changed.

## Decision Rights (DACI)

Driver: the GH-423 delivery session (`@pm`), whose specification resolves the boundary as DEC-1 and routes this record to `@decision-advisor` as DEC-6. Decider: the human owner at the GH-423 pull-request review; this R2 record stays `Proposed` until that review and `decision_date` stays null. Contributors: the specification, test-plan and plan authors, and `@decision-advisor` for this record. Reviewers: `@reviewer` and the human owner. Performers: `@coder` for the core, the entry, the suite's adoption and the wiring; `@toolsmith` for the `.opencode/**` guidance and the regenerated plugin; `@doc-syncer` for the phase-7 reconciliation; `@committer` for this record and its index row. Informed: developers and lanes running `pnpm test` or `pnpm check` in this repository.

**Type and rigor note.** This is a TDR. The decision is repository-internal gate tooling and release policy inside the delivered architecture: the monorepo layout and the release unit are already decided (ADR-0003, ADR-0009), no port, contract, schema or product command moves, the blast radius is this repository's gate, and reversal is one revert; the tie-breaker therefore keeps the narrower type, as it did for TDR-0081 on the same gate. The archetype is `policy`: the durable content is the rule every delivery must meet, and the pre-check is how the rule is enforced. Rigor is R2, not R1, because the boundary sets precedent for every delivery in the repository, chooses among mechanisms that look interchangeable, and changes what a gate fails on. It is not R3 because every load-bearing fact is repository-local and was read directly, the change is reversible by one revert, and nothing irreversible, legal, financial or safety-critical is involved. The AI does not accept this record.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The escape arm is taken when no changeset was added and asserts only that `packages/` outside testkit is unchanged, at line 145, with the stated intent at lines 137 and 138 | FACT | `tests/checks/privacy-release.test.ts:133-147` (read 2026-12-02) | The defect would have another cause and the boundary would not be the fix | High |
| The changeset arm requires exactly one added changeset, no modified or deleted pre-existing one, byte-identity of the rest, the five-package minor shape and a non-empty body | FACT | `tests/checks/privacy-release.test.ts:148-218` (read 2026-12-02) | C-5's preserved guarantees would be a different list | High |
| One fixed group of the five publishables, `baseBranch: main-tools`, `privatePackages: {version: false, tag: false}` | FACT | `.changeset/config.json` (read 2026-12-02) | DOC-4 and DOC-5's justifications and the remedy text would be wrong | High |
| ADR-0009 locks the five-package fixed group with testkit excluded and states nothing about which deliveries carry a changeset | FACT | `doc/decisions/ADR-0009-release-model-v1.md` C-1 and §Decision (read 2026-12-02) | A prior record would already decide the boundary and this record would supersede rather than fill a gap | High |
| `check` chains sixteen steps with `pnpm test` fourth; `test` is the battery runner; `pretest` builds | FACT | `package.json` scripts (read 2026-12-02) | The wiring points and the re-pin count would differ | High |
| CI's `ts-test` runs `pnpm test` and `ts-aggregate` runs `pnpm check`, and each first runs `git fetch --no-tags origin main-tools` | FACT | `.github/workflows/ci.yml` (read 2026-12-02) | The base would not resolve in CI and every CI lane would answer `cannot-classify` | High |
| The battery runner refuses before its single test spawn with exit 2 and exposes injectable seams (`childRunner`, `loadMap`, `ensureDirectory`) | FACT | `scripts/gate/battery-durations.ts` (`PRE_SPAWN_FAILURE_EXIT_CODE`, `RunOptions`; read 2026-12-02) | There would be no pre-spawn seam to wire and the wiring of DC-4 would need a different first surface | High |
| The aggregate chain is pinned in six assertion groups across five suites, two of the groups in the CI checks suite; the wiring suite pins sixteen steps and forbids `scripts/gate/` in the aggregate | FACT | `tests/gate/gate-wiring-invariants.test.ts:117-119`; `tests/checks/privacy-ci-wiring.test.ts`; `tests/checks/ci-checks.test.ts`; `tests/checks/license-ci-binding.test.ts`; `tests/checks/milestone-gate.test.ts`; test plan §2 (read 2026-12-02) | A partial re-pin would leave a stale literal that only one suite catches | High |
| The pre-PR range lint exits 2 with `ERROR` when it cannot verify and never records that as a pass | FACT | `scripts/lint-commit-range.sh` (usage and the `cannot verify` arms; read 2026-12-02) | DEC-3's three-way verdict would be a new convention rather than the repository's established one | High |
| The testing rule forbids a permanent suite from asserting a diff against a moving base and places branch-diff shape checks at pull-request-time gates | FACT | `.ai/rules/testing-strategy.md:92-93` (read 2026-12-02) | A-5's recorded tension would not exist and the suite could be re-homed without a decision | High |
| The only statement of the changeset-first order is one sentence in TDR-0077's implementation plan | FACT | `doc/decisions/TDR-0077-dispatch-owned-window-watch.md:509` (read 2026-12-02) | A lifecycle surface would already teach the order and C-7 would be met today | High |
| The gate's test step measured 27.8 minutes of a 1 707 s chain | FACT | TDR-0081 Context (GH-424 pm-notes, 2026-11-30) | The cost the pre-check avoids would be smaller and driver 5 weaker | High |
| The configured base resolves locally at pre-check time: a lane is provisioned at the base tip and CI fetches the base | ASSUMPTION | Spec A-1; the CI fetch step above | A host without the base cannot start the battery until it fetches; exit 2 names that remedy (RSK-8) | Medium |
| The battery runner owns the single test spawn of the aggregate's test step | ASSUMPTION | Spec A-2; `package.json` `test` | A second spawn path would bypass the runner's seam; the aggregate step still covers `pnpm check`, and the suite remains the backstop (RSK-6) | Medium |
| The reference host is representative of a developer host for the 1 000 ms bound | ASSUMPTION | Spec A-4; the test plan records it as `TA-1`, not as an assertion | A slower host fails the latency case by name with three recorded samples; the remedy is the host or the mechanism, never the bound | Medium |
| `packages/testkit/**` stays private and excluded from release | ASSUMPTION | Spec A-7; `.changeset/config.json`; ADR-0009 C-1 | DOC-5 would exempt publishable surface; the seventh revisit trigger fires | High |
| The pre-check's measured latency on the reference host (three samples and the median) | TO-CONFIRM | The change's latency case at delivery (test plan TC-CHGSET-028); not measured for this record | The bound could be unreachable on the reference host; the plan's stop trigger escalates the host and forbids widening the bound (RSK-1) | Low |
| The post-merge CI verdict for `ts-test` and `ts-aggregate` with the new aggregate step | TO-CONFIRM | Recorded as a review-time obligation in the test plan's §10 log | CI could answer `cannot-classify` on every lane if a job stopped fetching the base; TC-CHGSET-058 pins the fetch | Low |

## Mental Models & Techniques Used

- **First principles:** what must be true for "this delivery needs no changeset"? That it changed nothing the product executes. The gate must therefore look at the diff, not at the metadata, and must decide what counts as execution.
- **Inversion:** how could a release-affecting delivery pass as documentation-only? The gate watches only `packages/`. The rule defaults to exempt. A reader drops one endpoint of a rename or loses a deleted file. A class is widened until it swallows a lookalike (`docx/`, `packages/testkit-notes.md`, `.ai/memoryx/`). "Could not evaluate" renders as a pass. Each is closed by a constraint or a stated contract (C-1, C-4; the deletion and rename rules of DC-1).
- **Asymmetry of errors:** a false documentation-only pass ships unnoticed and is found, if ever, at release; a false requirement costs one changeset on a delivery that did not need it, is visible at the lane's first gate run, and is corrected by one reviewed edit. The decision puts every residual risk on the visible side.
- **Second-order thinking:** once the default is "requires", a new top-level area whose placement was forgotten fails loudly and cheaply at its first gate run, instead of shipping silently; the cost of omission moves from the release to the lane.
- **Systems thinking:** changed paths plus added changesets go in, one classification comes out, through one core and one anchor, to two surfaces that render the same words; the join between the surfaces cannot substitute a value, because there is nothing to substitute it with.
- **Opportunity cost:** a battery spent on a missing changeset buys nothing; the pre-check costs under a second and nothing else.
- **KISS and cognitive load:** five classes, one line (describes versus directs), one message that names the remedy, no new flag.
- **The paved road:** the three-way verdict mirrors the range lint's verdict set; the maintained class table mirrors TDR-0081's affected-tests map, a declared data file with a default toward the stricter outcome; both were kept rather than inventing a new gate convention.

## Alternatives Considered

The decision is one combination: the boundary of Decision 1, the verdict of Decision 2, the wiring of Decision 3 and the lifecycle surfaces of Decision 4. Each arm is screened in isolation against the constraints that bear on it; constraints outside an arm's reach are marked not reached rather than scored.

### Decision 1: The boundary

| | C-1 no false pass, no false failure | C-2 one core, one anchor |
|---|:---:|:---:|
| ALT-0 keep `packages/**` (minus testkit) as the only requiring class | ❌ | — |
| ALT-1 five-class allowlist, default requires | ✅ | ✅ |
| ALT-2 everything outside `doc/` requires | ❌ | — |
| ALT-3 classify by file extension | ❌ | ❌ |
| ALT-4 a denylist of release-affecting paths, default exempt | ❌ | — |
| ALT-5 the five classes stated twice, in the suite and in the pre-check | ✅ | ❌ |

Legend: ✅ passes · ❌ fails · — not reached.

#### Alternative 0 — Do Nothing: Keep `packages/**` Minus Testkit as the Only Requiring Class

- **Eligibility:** Not eligible (fails C-1).
- **Summary:** The delivered escape stands. No changeset added is read as documentation-only, and the only proof demanded is that no `packages/` path outside testkit changed.
- **Constraint compliance:** Fails C-1's first half: a delivery that edits `scripts/`, `tools/`, `.opencode/**`, `.ados-claude/**`, `.ai/rules/**`, `tests/**` or root build and CI configuration and adds no changeset passes as documentation-only. It never fails a documentation-only delivery, so the second half holds. C-2 is not reached (there is no pre-check). C-5 to C-8 hold because nothing moves.
- **Driver fit:** Serves driver 7 only; fails drivers 1, 3, 5 and 8.
- **Pros:** No artifact change.
- **Cons:** The silent false pass stays, and so does the misleading ~28-minute failure.
- **Why rejected:** It is the defect.

#### Alternative 1 — An Exhaustive Allowlist of Five Documentation-Only Classes With a Default of Changeset Required

- **Eligibility:** Eligible (passes C-1 to C-8).
- **Summary:** A path is exempt only by an explicit match against one of five declared classes (`doc/**`; the top-level `README.md`, `AGENTS.md` and `CLAUDE.md`; `.ai/memory/**`; `.changeset/**`; `packages/testkit/**`). Every other path, including any path the rule does not recognise, is release-affecting and requires a changeset. The testkit exemption is preserved deliberately.
- **Constraint compliance:** C-1 by the default direction (an unknown path requires) and by a positive fixture for every declared class, so no class is exempt without proof and none is silently dropped; C-2 by the table being exported data in one core module over one anchor. C-3 to C-8 are the subject of Decisions 2 to 4 and are met there.
- **Driver fit:** Best on all eight drivers.
- **Pros:** The dangerous error is unreachable by construction; the boundary is enumerable, reviewable and stated in one sentence; the one existing exemption keeps its justification.
- **Cons:** Root-level prose files other than the three named (`LICENSE`, `SECURITY.md`, `CONTRIBUTING.md`) and `.gitignore` require a changeset by default; every new top-level area must be placed on one side.
- **Why chosen:** It is the only boundary that both closes the silent false pass and keeps every delivered exemption.

#### Alternative 2 — Everything Outside `doc/` Requires a Changeset

- **Eligibility:** Not eligible (fails C-1).
- **Summary:** One class, `doc/**`. The top-level prose, `.ai/memory/**`, `.changeset/**` and `packages/testkit/**` all require a changeset.
- **Constraint compliance:** Fails C-1's second half: it drops the delivered testkit exemption, so a testkit-only delivery is failed for a changeset it does not need, and testkit's exclusion from release is a repository invariant (`.changeset/config.json`, the fixed-group check, ADR-0009 C-1), not a convenience. The first half holds.
- **Driver fit:** Serves drivers 1, 3 and 4; fails drivers 2 and 6.
- **Pros:** The smallest table; one class needs no justification beyond "is it under `doc/`".
- **Cons:** False failures on top-level prose and agent memory; the testkit exemption re-argued at every delivery.
- **Why rejected:** False failures erode trust in the gate as surely as false passes, and the testkit exemption encodes a repository invariant.

#### Alternative 3 — Classify by File Extension

- **Eligibility:** Not eligible (fails C-1 and C-2).
- **Summary:** A path is documentation-only when its extension is a documentation extension; everything else requires a changeset.
- **Constraint compliance:** Fails C-1: the rule is not exhaustive. The extension-less tools under `tools/`, templates and generated plugin files carry no extension, so the rule must exempt what it cannot read or require it, and whichever it does is a default the enumeration hides. Fails C-2: a list of extensions is not a reviewable statement of what a documentation-only delivery is, and `.changeset/config.json` (release metadata) and `package.json` (build configuration) share one extension, so the rule cannot place either.
- **Driver fit:** Fails drivers 1, 3 and 6.
- **Pros:** No path table to maintain.
- **Cons:** Unreviewable, and wrong for extension-less content.
- **Why rejected:** Not enumerable, not reviewable, wrong on the repository's own files.

#### Alternative 4 — A Denylist of Release-Affecting Paths With a Default of Exempt

- **Eligibility:** Not eligible (fails C-1).
- **Summary:** Enumerate what requires a changeset (`packages/*`, `scripts/**`, `tools/**`, `tests/**`, `.opencode/**`, and so on) and exempt everything else.
- **Constraint compliance:** Fails C-1: an unknown path, a new top-level area or a forgotten entry defaults to exempt, which is the dangerous direction. ALT-0 is this design with one entry.
- **Driver fit:** Serves driver 3; fails drivers 1 and 4.
- **Pros:** The list names what the team already ships changesets for.
- **Cons:** Every forgotten placement is a silent release.
- **Why rejected:** It inverts the default, and the cost of a forgotten entry is paid at release, invisibly.

#### Alternative 5 — The Five Classes Stated Twice, Once in the Suite and Once in the Pre-Check

- **Eligibility:** Not eligible (fails C-2).
- **Summary:** The chosen table, implemented once in the release suite and once in the pre-check.
- **Constraint compliance:** Passes C-1 on the day it is written. Fails C-2: two implementations of one boundary drift, and the first class added to one and not the other makes the surfaces disagree about what a documentation-only delivery is.
- **Driver fit:** Fails driver 3.
- **Pros:** No shared module; each surface stays self-contained.
- **Cons:** Drift between the two surfaces, discovered by a lane.
- **Why rejected:** G-5 exists to make that disagreement impossible.

### Decision 2: The pre-check's verdict contract

| | C-3 names the cause in under a second | C-4 `cannot-classify` never a pass | C-5 presence only, shape stays the suite's |
|---|:---:|:---:|:---:|
| ALT-0 two-way: `cannot-classify` folds into satisfied | ❌ | ❌ | ✅ |
| ALT-1 three-way: 0 satisfied, 1 missing-changeset, 2 cannot-classify | ✅ | ✅ | ✅ |
| ALT-2 three-way plus changeset-shape validation | ✅ | ✅ | ❌ |

#### Alternative 0 — A Two-Way Verdict That Folds `cannot-classify` Into Satisfied

- **Eligibility:** Not eligible (fails C-3 and C-4).
- **Summary:** Exit 0 or 1. An unresolvable base, a non-repository or a malformed invocation reads as exit 0.
- **Constraint compliance:** Fails C-4: on a host that has not fetched the base, the gate reports the release requirement met. Fails C-3: the cause of a stop is then a battery failure, not a named precondition.
- **Driver fit:** Fails drivers 4 and 5.
- **Pros:** Two exit codes; nothing new to learn.
- **Cons:** "Could not evaluate" reads as "satisfied".
- **Why rejected:** DEC-3; the repository's range lint already refuses to record a gate it cannot verify as a pass.

#### Alternative 1 — Three-Way: 0 Satisfied, 1 Missing-Changeset, 2 Cannot-Classify

- **Eligibility:** Eligible (passes C-3 to C-5).
- **Summary:** The pre-check answers one of three outcomes with its own exit code; `cannot-classify` names the one remedy (fetch or name a resolvable base) and is never a pass.
- **Constraint compliance:** C-3 by the bounded, ordered message and the sub-second bound; C-4 by the distinct exit 2 and the verdict text; C-5 by validating presence only.
- **Driver fit:** Best on drivers 4, 5 and 6.
- **Pros:** A lane reads the cause and the remedy; the gate never reports a requirement it could not evaluate; the convention already exists in the repository.
- **Cons:** One more exit code for a caller to handle.
- **Why chosen:** It is the only contract under which an unevaluable requirement is never reported as met.

#### Alternative 2 — Three-Way Plus Changeset-Shape Validation in the Pre-Check

- **Eligibility:** Not eligible (fails C-5).
- **Summary:** The pre-check also validates the five-package minor shape and the non-empty body, so a lane learns a wrong-shaped changeset in under a second as well.
- **Constraint compliance:** Fails C-5: the shape rule acquires a second home, so the suite's rule and the pre-check's must be kept in step and a future shape change lands in two places.
- **Driver fit:** Serves driver 5 for one more failure class; fails driver 3.
- **Pros:** One more fast failure.
- **Cons:** Two homes for one rule.
- **Why not selected:** The split of presence (pre-check) and shape (suite) is deliberate; moving the shape rule is a revisit trigger, not a default.

### Decision 3: Wiring ahead of the battery

| | C-3 before any battery start, both surfaces | C-6 verdict and cost unchanged | C-8 no CI topology change |
|---|:---:|:---:|:---:|
| ALT-0 no wiring: the suite alone | ❌ | ✅ | ✅ |
| ALT-1 the runner's pre-spawn seam plus one aggregate step | ✅ | ✅ | ✅ |
| ALT-2 a new CI job | ❌ | ✅ | ❌ |
| ALT-3 the runner's pre-spawn seam only | ✅ | ✅ | ✅ |
| ALT-4 the aggregate step only | ❌ | ✅ | ✅ |

#### Alternative 0 — No Wiring: The Suite Alone

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Adopt the shared core in the release suite; add no step ahead of the battery.
- **Constraint compliance:** Fails C-3: the cause is learned after the full battery. C-5 to C-8 hold.
- **Driver fit:** Serves driver 7; fails driver 5.
- **Pros:** One surface; no aggregate step; no re-pin.
- **Cons:** The ~28-minute failure stays, with a better message.
- **Why rejected:** G-3 is the ticket's second half.

#### Alternative 1 — The Battery Runner's Pre-Spawn Seam Plus One Step in the Aggregate Chain; CI Inherits

- **Eligibility:** Eligible (passes C-3, C-6 and C-8).
- **Summary:** The runner that owns the aggregate test step's single spawn runs the pre-check before that spawn, beside its existing pre-spawn refusals; the `check` chain gains one pre-check step immediately before `pnpm test`, so `/check` and `/check-fix` reach it with no per-lane configuration; the existing CI jobs invoke the same aggregate and need no change.
- **Constraint compliance:** C-3 by both surfaces answering before any spawn; C-6 by the satisfied arm proceeding to the single unchanged spawn; C-8 by adding no job.
- **Driver fit:** Best on drivers 4, 5 and 7.
- **Pros:** Reaches the lane that runs `pnpm test` and the lane that runs the aggregate; no second test execution; no topology change.
- **Cons:** Two wiring points to keep; six aggregate assertion groups across five suites to re-pin.
- **Why chosen:** It is the only wiring that reaches both surfaces a lane actually runs without touching CI.

#### Alternative 2 — A New CI Job

- **Eligibility:** Not eligible (fails C-3 and C-8).
- **Summary:** A dedicated CI job that runs the pre-check.
- **Constraint compliance:** Fails C-3: a CI job does not run on a lane's host before its local `pnpm test`, so the lane still pays the battery. Fails C-8: a job is added (NG-4).
- **Driver fit:** Fails drivers 5 and 7.
- **Pros:** A dedicated, visible check.
- **Cons:** A topology change that does not reach the lane.
- **Why rejected:** It changes what it must not and misses what it must reach.

#### Alternative 3 — The Runner's Pre-Spawn Seam Only

- **Eligibility:** Eligible (passes C-3 under A-2, C-6 and C-8).
- **Summary:** Wire only the battery runner's seam. `pnpm check` reaches it because its test step is `pnpm test`.
- **Constraint compliance:** C-3 holds while the runner owns the single test spawn (A-2); C-6 and C-8 hold.
- **Driver fit:** Equal to ALT-1 except on driver 4: the aggregate path then depends on the `test` script continuing to be the runner, and a change of that script silently drops the pre-check from the aggregate path.
- **Pros:** One wiring point; one fewer aggregate literal to re-pin.
- **Cons:** One seam away from RSK-6 recurring.
- **Why not selected:** The aggregate step is the belt to the runner's braces, and it costs one chain step.

#### Alternative 4 — The Aggregate Step Only

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Wire only the `check` chain.
- **Constraint compliance:** Fails C-3: a lane that runs `pnpm test` directly never reaches the step.
- **Driver fit:** Serves driver 7; fails driver 5.
- **Pros:** One wiring point that `/check` and `/check-fix` reach.
- **Cons:** The direct `pnpm test` lane keeps the slow failure.
- **Why rejected:** It misses one of the two surfaces a lane runs.

### Decision 4: The lifecycle surfaces

| | C-7 the surfaces a lane reads state the order |
|---|:---:|
| ALT-0 no lifecycle guidance; the pre-check's message teaches | ❌ |
| ALT-1 the four surfaces plus the guide; the runner agent is not a guidance home | ✅ |
| ALT-2 the same, plus the runner agent | ✅ |

#### Alternative 0 — No Lifecycle Guidance: The Pre-Check's Message Teaches

- **Eligibility:** Not eligible (fails C-7).
- **Summary:** Edit no prompt and no guide; a lane that meets the pre-check reads its remedy.
- **Constraint compliance:** Fails C-7: the order is still discovered by failing, only cheaply. C-5, C-6 and C-8 hold.
- **Driver fit:** Serves driver 6 by adding no prompt text; fails driver 5's intent, because the lane still learns the order by failing, only cheaply.
- **Pros:** No `.opencode/**` edit and no plugin regeneration (RSK-4 never arises).
- **Cons:** The order is learned, not stated, and the first gate run of every new lane fails once.
- **Why rejected:** G-4 and AC-F4-1 require the rule on the surfaces a lane reads.

#### Alternative 1 — The Four Surfaces Plus the Human Guide; the Runner Agent Is Not a Guidance Home

- **Eligibility:** Eligible (passes C-7).
- **Summary:** The delivery-phase agent prompt, the plan-execution command, the two gate commands and the human lifecycle guide's delivery phase each state, in their own register, that the changeset is added before the first gate run; the gate commands add that a pre-check failure is remedied by adding the changeset and re-running, not by investigating a test failure. The neutral runner agent runs what it is told and gains no release-metadata decision. The generated plugin is regenerated in the same change.
- **Constraint compliance:** C-7 by the conformance pins on the four sources, the guide and the four generated counterparts.
- **Driver fit:** Best on drivers 5 and 6.
- **Pros:** A lane learns the order before its first gate run; one phrase is pinned in three independent places.
- **Cons:** Four prompt and command edits and a plugin regeneration.
- **Why chosen:** These are the surfaces a lane reads before and during its first gate run, and no others.

#### Alternative 2 — The Same Surfaces Plus the Runner Agent

- **Eligibility:** Eligible (passes C-7).
- **Summary:** Also state the rule in the plan-execution runner agent.
- **Constraint compliance:** C-7 holds.
- **Driver fit:** Below ALT-1 on driver 6: a neutral executor that runs what it is told would acquire a decision about release metadata, and a fifth surface's text must then be kept in step with the other four.
- **Pros:** One more place a lane may read the rule.
- **Cons:** A neutral executor gains a decision it does not make (DEC-5).
- **Why not selected:** The pre-check's message already explains itself wherever the runner meets it.

## Decision

- **Decision:** Adopt ALT-1 of Decision 1 (the five-class allowlist with a default of changeset required), ALT-1 of Decision 2 (the three-way verdict), ALT-1 of Decision 3 (both wiring surfaces) and ALT-1 of Decision 4 (the four lifecycle surfaces). This record is `Proposed`; the human decider accepts it at the GH-423 pull request.
- **Rationale (tied to drivers):** The allowlist with a default of "requires" is the only boundary that makes the dangerous error unreachable (driver 1) while keeping every delivered exemption (driver 2); one core and one anchor remove the only way the two surfaces can disagree (driver 3); the three-way verdict keeps an unevaluable requirement from reading as met (driver 4); wiring both surfaces spends the battery only on deliveries that can pass the precondition (driver 5) with one vocabulary and no flag (driver 6) and an unchanged battery (driver 7); and a boundary that watches the whole repository makes the release note complete (driver 8).
- **Decider:** Juliusz Ćwiąkalski, human acceptance at the GH-423 pull-request review. The AI does not accept this record, and `decision_date` stays null until that acceptance.
- **Conditions for revisit:** The seven `revisit_triggers` in the front matter; the first retrospective after implementation sets `review_date`.

### DC-1: The boundary is an exhaustive allowlist, and the default is the safe direction

A delivery's changed paths are classified into exactly two outcomes: *release-affecting* (a changeset is required) and *documentation-only* (none is required). A path is documentation-only only when it matches one of the five declared classes; every other path, including any path the rule does not recognise, is release-affecting. The class table (spec DM-1) is a contract and not configuration: a future change to it is a change to this contract.

| Class | Paths | Why it is documentation-only |
|-------|-------|------------------------------|
| DOC-1 | `doc/**`, including `doc/changes/**`, `doc/spec/**`, `doc/decisions/**`, `doc/guides/**`, `doc/templates/**`, `doc/overview/**`, `doc/planning/**` | Documentation describes the product; it does not change what the product executes. |
| DOC-2 | The top-level `README.md`, `AGENTS.md` and `CLAUDE.md` | Repository-level prose: not package content, and not part of the executable guidance set the installer delivers. |
| DOC-3 | `.ai/memory/**` | Committed agent memory is advisory data that never overrides rules or code, and it is not shipped as executable guidance. |
| DOC-4 | `.changeset/**` | Release metadata itself: authoring or correcting release metadata is not a release of new surface. |
| DOC-5 | `packages/testkit/**` | `@delivery-os/testkit` is private and dev-only, excluded from the fixed group, from versioning and from every published dependency graph (`.changeset/config.json` `privatePackages`; the fixed-group check rejects testkit membership; ADR-0009 C-1). |

Everything not listed requires a changeset, without limitation: the five publishable `packages/*`, `scripts/**`, `tools/**`, `tests/**`, `.opencode/**`, `.ados-claude/**`, `.ai/agent/**`, `.ai/rules/**`, `.github/**`, and root workspace and build configuration. **The decision rule is "describes versus directs":** documentation describes the product; prompts, rules, scripts, schemas, tests, tools, CI and build configuration direct what it does, and therefore change it. By the same default, and stated as a consequence rather than an oversight, `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md` and `.gitignore` match no class and require a changeset (test plan TA-5, TC-CHGSET-007).

**Why the default-requires direction is the safe one.** The two errors a boundary can make are asymmetric. A false documentation-only pass ships release-affecting surface with no release note and is invisible until, at best, a release is read. A false requirement puts one changeset on a delivery that did not need one, is visible at the lane's first gate run, and is corrected by one reviewed edit to the table with a positive fixture. An allowlist whose default is "requires" can only err in the second direction; a denylist, and the delivered `packages/`-only rule, err in the first.

**Deletion and rename.** A deletion contributes one changed path, at the deleted path, and classifies like any other path: deleting a release-affecting file is release-affecting; deleting a documentation-class file is documentation-only. A rename contributes both endpoints, or appears as a deletion at the source plus an addition at the destination when rename detection is disabled; no representation may hide either endpoint. A rename across the boundary is therefore release-affecting through whichever side is release-affecting, and cannot pass as documentation-only through its documentation side.

**The changed-path set** is the union of the committed diff against the merge base of the configured base and `HEAD`, the working-tree diff against that merge base, and untracked-but-not-ignored files; ignored paths are never part of it. Classification is deterministic over that set and independent of the order in which git reports paths. This record decides the boundary; the test plan's fixtures prove it.

### DC-2: One classification core and one base anchor

The release suite and the pre-check import the same classification core and resolve the base through the same anchor export, the merge base of the configured base (`origin/main-tools`) and `HEAD`. The core is a pure function over an explicit changed-path list and an explicit added-changeset list, importable with no git read, no process spawn and no file write; each surface adapts its own git reads into it. Two independent implementations of one boundary drift, and one anchor is what makes the two surfaces classify the same diff after a sync merge has moved the base.

### DC-3: The pre-check's three-way contract, and what it does not do

| Outcome | Meaning | Exit code |
|---------|---------|-----------|
| satisfied | Every changed path is documentation-only, or a changeset was added against the base | 0 |
| missing-changeset | At least one release-affecting path changed and no changeset was added | 1 |
| cannot-classify | The base cannot be resolved, the path is not a repository, or the invocation is malformed | 2 |

The missing-changeset message names, in this order: that a changeset is missing, the count of release-affecting paths, a bounded list of those paths (at most ten, then a `+N more` tail), and the remedy (add one changeset under `.changeset/` listing the five fixed-group packages at `minor`; documentation-only deliveries need none). It never prints an unbounded path list, never an absolute path, a clock value or an environment value, and never exceeds 2 KiB. The pre-check performs no build, spawns no test runner and no child other than the bounded local git reads that produce the changed-path set, reads no network, writes no file, and classifies path strings without reading any file's body. Its determinism contract is byte-identical output for a fixed tree, base and classification.

`cannot-classify` is never a pass. It mirrors the repository's convention for a gate that cannot verify (the pre-PR range lint reports `ERROR` and refuses to record it as `PASS`): a release requirement that cannot be evaluated must not be reported as met. The direction is deliberately the opposite of TDR-0081's fail-open, and the two are consistent: for test selection the safe direction is "run more tests", and for a release requirement the safe direction is "do not report satisfied". TDR-0081's `--changed` selection is untouched by this record.

The pre-check does not validate the changeset's shape (five packages, minor levels, non-empty body). That remains the release suite's rule, so the two surfaces do not duplicate a contract: the pre-check is a pre-flight of the release requirement, not a replacement for the suite.

### DC-4: Wiring on both surfaces, before the battery, with the battery's verdict unchanged

1. **The battery runner** that owns the aggregate test step's single spawn runs the pre-check before that spawn, beside its existing pre-spawn refusals. A `missing-changeset` answer stops the run with exit 1 and the pre-check's message and spawns no test process; a `cannot-classify` answer stops it with exit 2 and the named remedy; a `satisfied` answer proceeds to the single unchanged test spawn. The runner carries the pre-check's own exit code and never coerces it to a pass.
2. **The aggregate `check` chain** gains one pre-check step immediately before `pnpm test`, so `/check` and `/check-fix`, which resolve the repository's gate command, reach it without per-lane configuration. The chain's six assertion groups across five suites are re-pinned with their intent preserved: the count assertion is replaced, never deleted, the five named checks keep their order, and the aggregate still contains no `scripts/gate/` path and no bypass token.

CI inherits the wiring through the two existing jobs that invoke the aggregate and the test step; no job is added, removed, renamed or reordered. The pre-check changes no pass or fail verdict of the battery itself: a green battery stays green and a red one red.

### DC-5: The lifecycle ordering rule

Four surfaces state, in their own register, that a lane adds its delivery's changeset before its first gate run: the delivery-phase agent prompt, where plan phases are executed; the plan-execution command, where a lane is told what to do per phase; the gate commands, where a lane that meets the pre-check's failure is told to add the changeset and re-run rather than to investigate a test failure; and the human-readable lifecycle guide's delivery phase, the mirror a human reads. The neutral runner agent is not a guidance home: it runs what it is told, the pre-check's message explains itself, and a neutral executor must not acquire a decision about release metadata. Any `.opencode/**` edit regenerates the `.ados-claude/**` plugin in the same change, and the prompt and doc conformance checks pin the phrase.

### DC-6: Stated residuals

- **Every new top-level repository area must be placed on one side of the boundary.** The class table is a maintained contract, exactly as the affected-tests map is. A forgotten placement fails loudly at the lane's first gate run, because the default requires a changeset; it never exempts silently.
- **A delivery that edits only pre-existing changesets is documentation-only at the pre-check** (every path is DOC-4) **and is caught by the suite's byte-identity rule.** The two surfaces answer different questions, and this is the intended division, not a contradiction.
- **The release suite keeps its moving-base, gate-time role** (spec A-5) although the testing rule prefers tree invariants over moving-base diffs, because the ticket requires the docs-only/missing-changeset distinction at the gate moment. The tension is recorded; moving the assertion to a pull-request-time gate is OQ-2, deferred, and a revisit trigger.
- **The pre-check does not validate changeset shape.** That stays the suite's rule (DC-3).
- **A lane that runs the test step outside both wired surfaces still reaches the slow failure.** The suite remains the backstop (RSK-6).
- **Two further consequences of the default, stated so they are not read as oversights.** `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md` and `.gitignore` require a changeset (DC-1). A host with no reachable base cannot start the battery until it fetches, and the `cannot-classify` message names that remedy (RSK-8).

### Constraint Compliance Attestation

The chosen combination satisfies C-1 through C-8. C-1: an exhaustive allowlist with a default of "requires" cannot exempt a path it does not recognise, every declared class carries a positive fixture, the testkit and `.changeset` exemptions are preserved, and a deletion or rename is classified at every endpoint it touches. C-2: one core module and one anchor export feed both surfaces, with no second statement of the table and no second base reference. C-3: both wired surfaces answer before any test process is spawned, with a bounded, ordered message in under one second on the reference host. C-4: `cannot-classify` is exit 2 with a named remedy and is never rendered satisfied. C-5: the pre-check validates presence only, and the suite's exactly-one, no-modification, five-package-minor, non-empty-body and byte-identity guarantees are unchanged. C-6: a satisfied pre-check spawns exactly one test process and leaves the battery's verdict and exit codes as delivered. C-7: the four surfaces and the guide state the order, and the generated plugin carries the same instruction. C-8: local reads only, no write, no network, no build, no dependency, no bypass flag, no CI topology change. No constraint is violated, so no accepted-risk exception is recorded.

## Trade-offs & Consequences

### Positive Outcomes

- A release-affecting delivery can no longer reach a release without a changeset because its edits lay outside `packages/`; the release note becomes complete for the whole repository, not for one directory.
- A lane learns a missing changeset, its count, a bounded list of paths and the remedy in under a second, before any test starts; the ~28-minute battery is spent only by deliveries that can pass the precondition.
- The boundary is stated once, in one reviewable sentence and five classes, and both surfaces render the same words.
- The dangerous error is closed by the direction of the default rather than by a reviewer's attention, and the mutation probes keep it closed.
- The change adds no dependency, no CI job and no product command surface, so it carries no product documentation, schema or support cost.

### Negative Outcomes

- The class table is a maintained contract: every new top-level area must be placed on one side, and that placement is real work at every new area.
- By default, root-level prose other than the three named files, and `.gitignore`, require a changeset; a convenience exemption for them must be a reviewed edit of the table, never a widening of a class.
- Two wiring points and six aggregate assertion groups across five suites must be kept in step with the chain; a change of the `test` script away from the runner leaves the aggregate step as the only pre-check on that path.
- A host that has not fetched the base cannot start the battery until it does.
- A lane that runs the test step outside both wired surfaces still pays the slow failure; the suite is the backstop, not a teacher.
- The release suite keeps a moving-base assertion that the testing rule would rather see as a tree invariant, and the tension stays recorded rather than resolved.

### Unresolved Questions

- [ ] The pre-check's measured latency on the reference host (three samples and the median) is recorded by the change's latency case at delivery, not by this record. Recommended default: if a sample exceeds 1 000 ms, escalate the host and never widen the bound (owner: the GH-423 delivery, TC-CHGSET-028).
- [ ] The post-merge CI verdict for `ts-test` and `ts-aggregate` with the new aggregate step is a review-time obligation the test plan records in its execution log. Recommended default: record the verdict in that log at the pull-request review (owner: the GH-423 pull-request review).
- [ ] Whether the branch-diff assertion should later move to a pull-request-time gate (OQ-2) stays deferred. Recommended default: leave it at the gate until a change proposes the move; this record's third revisit trigger then applies (owner: a future change).

## Implementation Plan

The change specification renders the decision into acceptance criteria, the test plan covers the boundary table, the unknown-path and mutation cases, the pre-check's contract and latency, the suite's adoption, the two wiring points and the four lifecycle surfaces, and the plan places the core, the entry, the wiring and the guidance. The change practises the rule it delivers: its own changeset is added first, before its first gate run, because it edits release-affecting surface. The work then lands the classification core with its boundary table as exported data and its suite, the pre-check entry with its three-way verdict, the release suite's adoption of the shared verdict, the runner seam and the aggregate step with the re-pins of the six assertion groups across five suites, the lifecycle guidance with the regenerated plugin, and finally the phase-7 documentation reconciliation. The pre-check is wired on the runner's command path rather than defaulted inside its library function, so the runner's delivered cases against non-git scratch roots stay green without edits.

Rollout is one change branch against `main-tools`, one pull request and the repository's normal review; no feature flag is needed because the precondition names its own remedy, and CI inherits through the existing jobs. Risk mitigation during implementation: the latency case is the plan's only wall-clock assertion and records all three samples on failure; a bypass flag, a CI topology change, a placement of the entry under `scripts/gate/`, a widened latency bound and any edit to a pre-existing changeset are stop-and-report triggers in the plan; and no whole-battery run starts inside a plan phase. Rollback is a single revert that removes the pre-check, its wiring, the suite's adoption and the guidance together; no data is migrated, and the change's own changeset leaves with the revert.

## Communication Plan

Audience: developers and lanes running `pnpm test` or `pnpm check` in this repository (governance `informed`). Message: the release gate now says the changeset is missing, by name and with the remedy, before any test starts; a documentation-only delivery, a testkit-only one included, still needs nothing; and the changeset is added before the first gate run. Channel: the change pull request, the four lifecycle surfaces with their generated counterparts, the lifecycle guide's delivery phase, and the phase-7 release-suite, gate and lifecycle spec pages. Timing: at rollout.

## Verification Criteria

- **AC-F1-1 (the missing-changeset fixture):** the pre-check exits 1 and names the missing changeset, the count, a bounded list (at most ten paths, then `+N more`) and the remedy; one warm-up then three timed invocations, with the median and every sample under 1 000 ms and all three recorded (TC-CHGSET-020, -024, -028).
- **AC-F1-2 and AC-F1-3 (a documentation-only delivery passes):** every DOC-1 to DOC-5 path, testkit-only and `.changeset`-only deliveries included, exits 0 as documentation-only with no changeset (TC-CHGSET-001 to -005, -021, -022).
- **AC-F1-4:** one changeset plus release-affecting edits exits 0 as satisfied, whatever the changeset's shape (TC-CHGSET-023).
- **AC-F1-5 (an unknown path is release-affecting):** `newarea/**`, `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md` and the prefix lookalikes (`docx/`, `packages/testkit-notes.md`, `.ai/memoryx/`) classify release-affecting, and the inverted-default, widened-testkit and widened-doc mutants are caught by name while the live module passes the same table (TC-CHGSET-007, -010, -011).
- **AC-F2-1 to AC-F2-4 (the release suite):** a release-affecting delivery with no changeset fails by the missing-changeset verdict and not by a bare path list; a documentation-only delivery passes every arm; the exactly-one, no-modification, five-package-minor, non-empty-body and byte-identity guarantees hold; and an unresolvable base, a non-repository and a malformed invocation exit 2 and are never rendered satisfied (TC-CHGSET-040 to -046).
- **AC-F3-1 and AC-F3-2 (zero spawns):** on a missing changeset the test process is spawned 0 times through the battery runner and through the aggregate chain, and the chain stops with the pre-check's exit code and message (TC-CHGSET-050, -051, -054, -056).
- **AC-F3-3 (verdict preserved):** on a satisfied pre-check exactly one test process is spawned, a green child stays green and a red child stays red with its own exit code (TC-CHGSET-052, -053).
- **AC-F4-1 (the lifecycle order):** the delivery-phase prompt, the plan-execution command, both gate commands and the lifecycle guide's delivery phase state the changeset-before-the-first-gate-run rule, and the four generated counterparts carry the same instruction; removing the phrase from a copy fails by name (TC-CHGSET-060 to -064).
- **AC-F5-1 (determinism):** two runs over the same tree and base are byte-identical, the classification is independent of the order the paths are presented in, and neither run touches the network, writes a file or spawns a build or a test runner (TC-CHGSET-013, -029, -080).
- **The six aggregate assertion groups across five suites:** `check` is 17 steps with exactly one pre-check step immediately before `pnpm test`; the equality literals among them are identical to each other and to the manifest, and the structural pins move consistently with those literals; the count assertion is replaced and not deleted; and a mutation that drops the step or moves it after `pnpm test` fails the order assertion by name (TC-CHGSET-055, -057).
- **CI preconditions:** the job set is unchanged and `ts-test` and `ts-aggregate` still fetch `origin main-tools` before they run (TC-CHGSET-058).
- **This delivery's own release intent:** exactly one changeset is added, five packages at `minor` with a body, before the change's first gate run, and every pre-existing changeset is byte-identical (F-6, TC-CHGSET-070, -072).
- **Battery runs spent on a missing-changeset failure:** 0 on both wired surfaces — Target: 0 — Window: every delivery after merge; observed as the pre-check verdict in the lane's gate log, which distinguishes "no changeset was needed" from "the check did not run".
- **Release-affecting deliveries classified documentation-only:** 0 across the boundary table, the unknown-path case and the mutation probes — Target: 0 — Window: every run of the boundary suite.
- **Documentation-only deliveries blocked for a missing changeset:** 0 across DOC-1 to DOC-5 — Target: 0 — Window: every run of the boundary suite.

## Confidence Rating

High. Every load-bearing fact the record rests on was read from the repository on 2026-12-02, each of the rejected boundaries fails a stated constraint rather than a preference, and the chosen default makes the dangerous error unreachable by construction, which the mutation probes keep true. The residual uncertainty is execution-level and named: the measured latency on the reference host and the post-merge CI verdict, each with a recorded obligation and a remedy that never widens the contract.

## References

- GH-423 specification (`doc/changes/2026-12/2026-12-02--GH-423--release-gate-docs-only/chg-GH-423-spec.md`): DEC-1 to DEC-6, F-1 to F-6, DM-1 to DM-4, NFR-1 to NFR-10, RSK-1 to RSK-9, A-1 to A-8, AC-F1-1 to AC-F5-1, Appendix A (the classification table) and Appendix B (why the rejected boundaries fail).
- GH-423 test plan (`chg-GH-423-test-plan.md` in the same change folder): TC-CHGSET-001 to 080, TR-1 to TR-5, TA-5 and TA-6 (the declared consequences of the default).
- GH-423 plan (`chg-GH-423-plan.yaml` in the same change folder): phase 1's declaration of this record and its index row; the stop-and-report triggers.
- [TDR-0081](TDR-0081-gate-battery-duration-and-affected-selection.md): the gate battery's duration report and affected-file selection; the neighbouring record on the same gate, not superseded.
- [ADR-0009](ADR-0009-release-model-v1.md): the release unit this record does not reopen.
- `tests/checks/privacy-release.test.ts`: the release suite and its TC-RELEASE-001 block.
- `.changeset/config.json` and `scripts/checks/changesets-group.ts`: the changesets authority.
- `package.json`: the `check` chain, `test` and `pretest`.
- `scripts/gate/battery-durations.ts`: the battery runner's pre-spawn refusals and seams.
- `scripts/lint-commit-range.sh`: the `PASS` / `FAIL` / `SKIP` / `ERROR` convention the three-way verdict mirrors.
- `.github/workflows/ci.yml`: the `ts-test` and `ts-aggregate` jobs and their base fetch.
- `.ai/rules/testing-strategy.md`: the moving-base rule and the pull-request-time placement of branch-diff checks.
- TDR-0077 (`doc/decisions/TDR-0077-dispatch-owned-window-watch.md`, line 509): the one prior statement of the changeset-first order.

## Revision

### 2026-12-02 — correction of the aggregate-pin count throughout the record (DoR iteration 2); not a design change

- **Status:** unchanged — `Proposed`, `decision_date: null`. The owner accepts or rejects this record at the GH-423 pull-request review; this revision grants no authority and records no acceptance.
- **Trigger:** the Definition-of-Ready gate's iteration 2 on GH-423, which disproved this record's count of the aggregate pins against the delivered test files, read 2026-12-02. The first pass corrected the Evidence row and the Implementation Plan; the delivery session then authorised extending the same correction to the five remaining sites. No PM ruling was taken for this revision.
- **What this record had wrong (the earlier wording, quoted).** Seven statements counted the aggregate pins as four: the Evidence table's row said the aggregate literal is "pinned in four suites" and cited four files; the Implementation Plan said "the four re-pins"; the governance `performers` entry for `@coder` said "the four aggregate re-pins"; the Decision 3 ALT-1 cons said "four aggregate literals to re-pin"; DC-4's second item said "The chain's four pinned literals"; one Negative Outcomes bullet said "four aggregate literals"; and the Verification Criteria bullet for TC-CHGSET-055 and -057 was labelled "The four aggregate literals" and said "the four pinned literals are identical to each other and to the manifest". The delivered files carry six assertion groups across five suites: `tests/gate/gate-wiring-invariants.test.ts` (the step count, the first-five slice and the no-`scripts/gate/` assertion, lines 117 to 119); `tests/checks/privacy-ci-wiring.test.ts` (the `AGGREGATE` literal, line 155); `tests/checks/ci-checks.test.ts` (the main literal at line 705 and the GH-422 block's exact-chain list at line 848, two groups in one suite); `tests/checks/license-ci-binding.test.ts` (the `PINNED_CHECK` literal, line 116); and `tests/checks/milestone-gate.test.ts` (the first-five slice, the tripwire, `memoryIndex` and the length, lines 36 to 66). The wiring suite's non-builtin import pin `["yaml"]` (TC-GWIRE-005, line 283) is not one of the six: it stays untouched because the runner spawns the pre-check rather than importing it.
- **Corrected statements now carried by this record.** The Evidence row states that the aggregate chain is pinned in six assertion groups across five suites and cites all five files. The Implementation Plan states that the aggregate step lands with the re-pins of those six assertion groups across five suites. The governance entry, the ALT-1 cons, the Negative Outcomes bullet and the Verification Criteria label name six aggregate assertion groups across five suites. DC-4's second item states that the chain's six assertion groups across five suites are re-pinned with their intent preserved. The Verification Criteria bullet states its equality clause in the test plan's own split (TC-CHGSET-057, steps 1 and 2): the equality literals among the six are identical to each other and to the manifest, and the structural pins move consistently with those literals. That split is the precise equivalent of "the pinned literals are identical" for a population that is not all string literals; it restates the test plan's assertion and adds no criterion.
- **Sections amended:** the Evidence table (one FACT row's statement and source) and the Implementation Plan (one clause) in the first pass; and five further sites, in each of which only the count phrase moved: the front matter's governance `performers` entry for `@coder`, the Decision 3 ALT-1 cons, DC-4's second item, one Negative Outcomes bullet, and the Verification Criteria bullet for TC-CHGSET-055 and -057 (its label and its equality clause, the latter as stated above). Plus this revision entry.
- **Unchanged:** the decision itself. The four chosen alternatives and every other decision arm, DC-1 to DC-6, the five-class boundary, the three-way verdict contract, C-1 to C-8, the drivers, the Attestation, Trade-offs, Verification Criteria, the Confidence Rating, the DACI assignment, the classification, `status` and `decision_date` keep their substance: no arm is re-chosen, no option is added or removed, no boundary class moves. DC-4's rule is as decided: the aggregate chain gains one pre-check step immediately before `pnpm test`, the pins are re-pinned with their intent preserved, the count assertion is replaced and never deleted, the five named checks keep their order, and the aggregate still contains no `scripts/gate/` path and no bypass token; only its count phrase reads six. No live sentence of this record states the delivered population as four; the count of four appears only in this entry, as the quoted earlier wording.

### 2026-12-02 — owner-acceptance correction list (review iteration 1); no decision change

- **Status:** unchanged — `Proposed`, `decision_date: null`. This list records work owed at acceptance; it grants no authority and changes no clause of the decision.
- **Why a list, not an edit.** The items below are record hygiene: stale citations and file line anchors that moved with later revisions. The delivery's stop-and-report rule places record corrections in the owner-acceptance pass, so they are carried here instead of rewritten mid-delivery.
- **Corrections owed at acceptance:**
  1. The revision entry above cites `AGGREGATE` at line 155, `PINNED_CHECK` at line 116, the `ci-checks` main literal at line 705 and its exact-chain list at line 848, and `milestone-gate` at lines 36 to 66. The delivered files read `AGGREGATE` at line 29 of `tests/checks/privacy-ci-wiring.test.ts`, `PINNED_CHECK` at line 21 of `tests/checks/license-ci-binding.test.ts`, and the milestone group at lines 30 to 67 of `tests/checks/milestone-gate.test.ts`; the `ci-checks` anchors are to be re-read against the file at acceptance.
  2. The governance `contributors` entries cite the GH-423 specification v1.1, test plan v1.2 and plan v1.0. The current revisions at review iteration 1 are the specification v1.2, the test plan v1.5 and the plan v1.4; the citation is to be moved to the revisions current at acceptance.
- **Review finding F-1 needs no entry here.** The live release suite's no-added-changeset arm supplies the pre-existing byte-identity violations to `releaseVerdict`, so DC-6's second residual and C-5's verification clause hold as written; the alternative correction of those two clauses is not owed.
- **Unchanged:** the decision, DC-1 to DC-6, C-1 to C-8, the alternatives, the Attestation, the Trade-offs and the Verification Criteria keep their substance.
