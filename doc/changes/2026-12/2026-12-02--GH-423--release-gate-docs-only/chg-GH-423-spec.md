---
change:
  ref: GH-423
  type: feat
  status: Proposed
  slug: release-gate-docs-only
  title: "M4-S52: TC-RELEASE-001 fails a change that edits `packages/` before its changeset exists (M4)"
  owners: ["Juliusz Ćwiąkalski"]
  service: "the repository release-integrity gate: the release suite's exactly-one-changeset rule, the fast changeset pre-check, and the gate battery that runs before the aggregate check completes"
  milestone: "M4: Jaiship-native delivery"
  labels: [gate, release, changesets, testing, lifecycle, m4]
  version_impact: minor
  audience: internal
  security_impact: none
  risk_level: low
  dependencies:
    internal:
      - "the release-integrity suite and its TC-RELEASE-001 exactly-one-changeset rule"
      - "the changesets authority (.changeset/config.json and the fixed-group check)"
      - "the gate battery runner and the aggregate check chain"
      - "the delivery-phase agent prompt, the plan and gate commands, and the human lifecycle guide"
    external: []
---

# CHANGE SPECIFICATION

> **PURPOSE**: Separate "this delivery legitimately needs no changeset because it only changes documentation" from "this delivery changed release-affecting surface and has not added its changeset yet", so a lane is told the real cause in under a second instead of losing a full ~28-minute gate battery to a misleading assertion.

## 1. SUMMARY

The repository's release-integrity suite currently infers a documentation-only delivery from the *absence* of an added changeset: when no changeset is added, it only asserts that no `packages/` path differs. A delivery that edits publishable surface and has not yet committed its changeset is therefore indistinguishable from a documentation-only delivery, and is failed by the very escape that is meant to permit docs-only work.

This change replaces that inference with an explicit, enumerable path-classification contract shared by the release suite and a new fast pre-check. The pre-check classifies the delivery's changed paths and, when release-affecting surface changed with no changeset added, names the missing changeset and its remedy in under a second — before the battery is spawned, in the battery runner and in the aggregate gate. The lifecycle surfaces also tell a lane to add its changeset before its first gate run.

## 2. CONTEXT

### 2.1 Current State Snapshot

- The release suite is `tests/checks/privacy-release.test.ts`. Its TC-RELEASE-001 block (lines 133–227) derives the added changeset from the diff against the base branch (`origin/main-tools`), then runs two arms.
- The **escape arm** is lines 136–147: when `addedChangesetPaths()` is empty, the suite takes the diff of `packages/` against the base, removes `packages/testkit/` (private and dev-only), and asserts the remainder is empty (`expect(publishable).toEqual([])`, line 145). The comment at lines 137–138 states the intent: "Docs-only deliveries change no publishable surface and legitimately ship no changeset. Anything touching a publishable path must ship one."
- The **changeset arm** is lines 148–166: exactly one added changeset, no pre-existing changeset modified or deleted, and every pre-existing changeset byte-identical. Lines 168–218 validate the added changeset's five-package minor shape and the mutation probes.
- The changesets authority is `.changeset/config.json`: one `fixed` group of the five publishables (`@delivery-os/core`, `@delivery-os/adapters`, `@delivery-os/cli`, `@delivery-os/mcp`, `@delivery-os/opencode`), `baseBranch: main-tools`, `privatePackages: {version: false, tag: false}`. `scripts/checks/changesets-group.ts` validates the group, the `testkit` exclusion, and the private-package flags. Neither surface has a pre-flight that names a missing changeset before a test run.
- The gate battery is reached through the root manifest: `test` runs the battery runner, whose sole test spawn is the Bun test process; the aggregate `check` chains `lint → format:check → typecheck → test → check:boundaries` and then the invariant checks. The battery is the ~28-minute step (measured 25–33 minutes per run on the reported lane; the delivered TDR-0081 measures the same step at 27.8 minutes).
- The current lifecycle truth is specced in `doc/spec/features/feature-privacy-guard.md` (the release suite row of the QA strategy, line 250, and NFR-8 at line 236) and `doc/spec/features/feature-quality-gates-and-pr.md` (the gate surface); the delivery phase is specced in `doc/spec/features/feature-delivery-lifecycle.md` and mirrored in `doc/guides/change-lifecycle.md`. No current-truth page states the docs-only/missing-changeset distinction, and no agent or command prompt tells a lane to add its changeset before its first gate run. The only place the intent appears at all is a single sentence in a decision record's implementation plan (TDR-0077: "The change's changeset exists before any gate run"), which is not a lifecycle surface a lane reads.

### 2.2 Pain Points / Gaps

- **The inference is wrong, and it is wrong in the dangerous direction.** "No changeset added" is read as "docs-only"; the only proof demanded is "no `packages/` path changed". A delivery that edits `packages/` and has not committed its changeset at gate time is failed with `expect(publishable).toEqual([])` at line 145 — an assertion that names seventeen paths and no cause, and that a reader must reverse-engineer into "you forgot your changeset".
- **The failure is discovered at maximum cost.** The assertion lives in the battery, so the lane pays a full battery run before learning the cause: reported 25–33 minutes per run, four runs on one lane.
- **The escape's notion of "publishable" is far narrower than the release it guards.** It watches only `packages/` (minus testkit). A delivery that changes only `scripts/`, `tools/`, `.opencode/**` agent and command definitions, `.ai/rules/**`, `tests/**`, or root build/CI configuration changes what the product executes and is delivered practice-ships a changeset (for example the delivered GH-424 changeset for a gate-tooling change), yet under the current escape such a delivery would pass with no changeset at all.
- **No fast path names the cause.** There is no pre-flight that says "a changeset is missing" in under a second; the only surfaces that could say it are the battery (slow) and the changesets-group check (which validates the group's shape, not a delivery's changeset).
- **No lifecycle surface states the ordering rule.** The delivery phase, the plan execution command, and the gate commands never tell a lane to add its changeset before its first gate run, so the correct order is discovered only by failing.

## 3. PROBLEM STATEMENT

Because the release-integrity suite infers a documentation-only delivery from the absence of an added changeset and then proves only that `packages/` is untouched, a lane that changes release-affecting surface and runs the gate battery before committing its changeset is failed by the escape meant to permit docs-only deliveries, resulting in a misleading failure after a full ~28-minute battery run, a repeated cost of 25–33 minutes per attempt, and no fast surface that names the actual cause or the remedy.

## 4. GOALS

- **G-1**: The release gate classifies a delivery by its diff — which paths changed — not by whether a changeset happens to be present, and never lets a release-affecting delivery pass as documentation-only.
- **G-2**: When release-affecting surface changed and no changeset was added, the failure names the missing changeset and the remedy, and bounds the offending-path output.
- **G-3**: A fast pre-check names the missing changeset and fails in under a second, before any battery run starts.
- **G-4**: The delivery lifecycle tells a lane to add its changeset before its first gate run.
- **G-5**: The classification boundary is stated once, in one shared core consumed by both the suite and the pre-check, so the two surfaces cannot disagree about what a documentation-only delivery is.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|--------|--------|
| Wall-clock time of the pre-check invocation from start to a missing-changeset verdict on the reference host (the pre-check process alone; the invoking chain's preceding build, lint, format, and typecheck steps are not part of this figure and are declared as a residual in section 22) | Under 1 000 ms on every measured warm invocation: one warm-up invocation, then three timed invocations of the same missing-changeset case, with the median and every one of the three samples < 1 000 ms and all three values recorded |
| Battery runs spent on a missing-changeset failure | 0 after wiring (the pre-check stops the run before the test process is spawned) |
| Release-affecting deliveries classified documentation-only | 0 across the boundary table and its mutation probes |
| Documentation-only deliveries blocked for a missing changeset | 0 |
| Test/command surfaces that state the add-the-changeset-first rule before the first gate run | Every surface named in F-4 (100%) |
| New dependencies and lockfile changes | 0 |

### 4.2 Non-Goals

- **NG-1**: Does not change the changesets fixed group, its five-package membership, or the minor-level policy.
- **NG-2**: Does not weaken or relax the pre-existing byte-identity guarantee over changesets already on the base.
- **NG-3**: Does not re-deliver GH-424's duration report or affected-file selection; TDR-0081 stays the record for those.
- **NG-4**: Does not add a CI job or change CI topology; the pre-check rides the existing aggregate invocation.
- **NG-5**: Does not add a dependency, a lockfile change, or a new product CLI command family.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | A path-classification contract for release impact | G-1 and G-5: the one boundary both surfaces read, expressed as an enumerable allowlist of documentation-only classes with a default of "requires a changeset" |
| F-2 | A fast changeset pre-check with a named failure and a three-way exit contract | G-2 and G-3: the sub-second surface that names the cause, its remedy, and the offending paths |
| F-3 | Pre-check wiring ahead of every battery start | G-3: the ~28-minute battery never starts when the changeset is missing, in the battery runner and in the aggregate gate |
| F-4 | A lifecycle ordering rule: the changeset exists before the first gate run | G-4: the lane learns the order from the surfaces it reads, not from a failed battery |
| F-5 | Release-suite adoption of the shared classification | G-1 and G-5: the delivered suite stops inferring docs-only from absence and reports the same missing-changeset verdict |
| F-6 | The change's own release intent | Practises the rule it delivers: this change edits release-affecting surface, so its changeset is added before its first gate run |

### 5.1 Capability Details

**F-1 — Classification contract.** A delivery's changed paths are classified into exactly two outcomes: *release-affecting* (a changeset is required) and *documentation-only* (no changeset required). The classification is an exhaustive allowlist: a path is documentation-only only when it matches one of the declared documentation-only classes; every other path, including any path the rule does not recognise, requires a changeset. This is the central safety property: an unknown path can never be silently exempted.

The boundary is enumerable and is stated in one place (the shared classification core) and rendered in the current-truth documentation by the phase-7 reconciliation:

| Class | Paths | Why it is documentation-only |
|-------|-------|------------------------------|
| DOC-1 | `doc/**` (including `doc/changes/**`, `doc/spec/**`, `doc/decisions/**`, `doc/guides/**`, `doc/templates/**`, `doc/overview/**`, `doc/planning/**`) | Documentation describes the product; it does not change what the product executes |
| DOC-2 | Top-level prose: `README.md`, `AGENTS.md`, `CLAUDE.md` | Repository-level prose documentation; not package content and not part of the executable guidance set the installer delivers |
| DOC-3 | `.ai/memory/**` | Committed agent memory is advisory data that never overrides rules or code, and it is not shipped as executable guidance |
| DOC-4 | `.changeset/**` | Release metadata itself: a delivery that only authors or corrects release metadata is not itself a release of new surface |
| DOC-5 | `packages/testkit/**` | `@delivery-os/testkit` is private and dev-only, excluded from the fixed group, from versioning, and from every published dependency graph (`.changeset/config.json` `privatePackages: {version: false, tag: false}`; the fixed-group check rejects testkit membership) |

Everything not listed above requires a changeset. This includes, without limitation: `packages/*` other than testkit, `scripts/**`, `tools/**`, `tests/**`, `.opencode/**`, `.ados-claude/**`, `.ai/agent/**`, `.ai/rules/**`, `.github/**`, and root workspace/build configuration. The line is "describes versus directs": documentation describes the product; prompts, rules, scripts, schemas, tests, CI and build configuration direct what it does, and therefore change it.

The private-testkit exemption is preserved deliberately (DOC-5), not dropped: it is the one existing exemption the delivered suite already encodes, and `.changeset/config.json` and `scripts/checks/changesets-group.ts` make testkit's exclusion from release a repository invariant rather than a convenience.

The changed-path set is the union of (a) the committed diff against the merge base of the configured base branch and `HEAD`, (b) the working-tree diff against that merge base, and (c) untracked-but-not-ignored files. Ignored paths (`tmp/**`, `.ai/local/**`, `node_modules/**`, build output) are never part of the set.

A **deletion** contributes one changed path, at the path that was deleted, and is classified exactly like any other changed path: deleting a release-affecting file is release-affecting and requires a changeset; deleting a documentation-class file is documentation-only.

A **rename** contributes both of its endpoints — the source path and the destination path — or, where the reader disables rename detection, the pair appears as a deletion at the source plus an addition at the destination. No representation may hide either endpoint. A rename across the boundary therefore classifies both sides: `packages/core/x.ts` → `doc/x.md` is release-affecting because its source is, and `doc/y.md` → `scripts/y.ts` is release-affecting because its destination is, so neither can pass as documentation-only.

Classification is deterministic over that set and independent of the order in which git reports paths.

**F-2 — Fast changeset pre-check.** A standalone executable classifies a delivery and reports one of three outcomes:

| Outcome | Meaning | Exit code |
|---------|---------|-----------|
| satisfied | Either every changed path is documentation-only, or a changeset was added against the base | 0 |
| missing-changeset | At least one release-affecting path changed and no changeset was added | 1 |
| cannot-classify | The base cannot be resolved, the path is not a repository, or the invocation is malformed | 2 |

The missing-changeset message names, in this order: that a changeset is missing, the count of release-affecting paths, a bounded list of those paths (at most ten, then a `+N more` tail), and the remedy — add one changeset file under `.changeset/` listing the five fixed-group packages at `minor`, and note that documentation-only deliveries need none. The message never prints an unbounded path list and never exceeds 2 KiB in total.

The pre-check performs no build, spawns no test runner, spawns no child process other than the bounded local git reads that produce the changed-path set, reads no network, and writes no file. Its determinism contract is byte-identical output for a fixed tree, base, and classification.

`cannot-classify` is never a pass. It mirrors the repository's established gate convention for a gate that cannot verify (the pre-PR range lint reports `ERROR` and refuses to record it as `PASS`), because a release requirement that cannot be evaluated must not be reported as met. Its message names the one remedy (fetch or name a resolvable base).

The pre-check does not validate the changeset's shape (five packages, minor levels, non-empty body); that remains the release suite's rule, so the two surfaces do not duplicate a contract.

**F-3 — Wiring ahead of the battery.** Two surfaces are wired, and the battery is never spawned before the pre-check has answered:

1. **The delivered battery runner** that owns the aggregate test step runs the pre-check before it spawns the test process, alongside its existing pre-spawn refusals. A missing-changeset answer stops the run with the pre-check's exit code and message and spawns no test process; a cannot-classify answer stops the run with its named remedy; a satisfied answer proceeds to the single test spawn unchanged.
2. **The aggregate gate chain** runs the pre-check as its own step before the test step, so `/check` and `/check-fix`, which resolve the repository's gate command, reach it without any per-lane configuration.

The pre-check is a pre-flight of the release requirement, not a replacement for the release suite: the suite still runs inside the battery and still validates presence, shape, and byte-identity. The pre-check adds no second test execution and changes no pass/fail verdict of the battery itself.

CI inherits the wiring through the existing job that invokes the aggregate; no job is added, removed, renamed, or reordered.

**F-4 — Lifecycle ordering rule.** Four surfaces state, in their own register, that a lane adds its changeset before its first gate run:

- the delivery-phase agent prompt (`@coder`), where the lane's plan phases are executed;
- the plan-execution command (`/run-plan`), where the lane is instructed what to do per plan phase;
- the gate commands (`/check`, `/check-fix`), where a lane that meets the pre-check's failure is told to add the changeset and re-run rather than to investigate a test failure;
- the human-readable lifecycle guide: **exactly one sentence inside the `### 6) delivery` section** of `doc/guides/change-lifecycle.md` (the delivery phase section), and nowhere else in that guide, as the mirror a human reads. The `**Delivery mode**` block of the same guide (the block that states delivery commit-trigger ownership) is not a home for this rule and does not carry it.

`@runner` stays a neutral executor and is not a guidance home: it runs what it is told to run, and the pre-check's own message is self-explaining. Any `.opencode/**` edit in this capability regenerates the `.ados-claude/**` plugin in the same change, and the prompt and doc conformance checks stay green.

**F-5 — Release-suite adoption.** The release suite consumes the same classification core as the pre-check:

- When no changeset was added, the suite classifies the changed paths. A documentation-only delivery passes (both the TC-RELEASE-001 arm and the shape arm that currently returns early). A release-affecting delivery fails with the missing-changeset verdict — naming the missing changeset and its remedy — instead of the raw path-list assertion at line 145.
- When a changeset was added, the exactly-one rule, the no-modification/no-deletion rule, the five-package minor shape, the non-empty body, and the byte-identity of every pre-existing changeset are unchanged. `.changeset/install-lifecycle-minor.md` stays byte-identical; the change adds no edit to any delivered changeset.
- The suite reports the same classification vocabulary as the pre-check, so a lane that reads either surface learns the same boundary.

**F-6 — The change's own release intent.** This change edits release-affecting surface (the release suite, a new check, the battery wiring, and agent/command prompts). Under the rule it delivers, it needs a changeset, and it adds one at the start of delivery — before its own first gate run. The changeset lists the five fixed-group packages at `minor` and carries a body naming the docs-only/missing-changeset distinction and the pre-check.

## 6. USER & SYSTEM FLOWS

```
Flow 1 — Lane edits release-affecting surface, forgets the changeset
  @coder executes a plan phase that touches packages/, scripts/, or prompts
    → lane starts its first gate run
    → battery runner invokes the pre-check (or the aggregate chain has already done so)
    → pre-check classifies: release-affecting; changesets added: 0
    → exit 1, message names "missing changeset", the bounded paths, and the remedy
    → lane adds .changeset/<slug>-minor.md (five packages, minor) and re-runs
    → pre-check satisfied → the single test spawn runs → the suite validates shape and byte-identity

Flow 2 — Documentation-only delivery
  lane edits doc/** (and/or README/AGENTS, .ai/memory, .changeset) only
    → pre-check classifies every path documentation-only
    → exit 0, no changeset required
    → battery proceeds; the release suite's docs-only arm passes

Flow 3 — Testkit-only delivery
  lane edits packages/testkit/** only
    → pre-check classifies every path documentation-only (DOC-5)
    → exit 0, no changeset required

Flow 4 — The pre-check cannot classify
  base branch not fetched / path is not a repository / malformed invocation
    → exit 2, message names the unresolvable base or the malformed invocation and the remedy
    → the battery does not start; the lane remedies the precondition and re-runs

Flow 5 — A lane reads the lifecycle before its first gate run
  @coder / /run-plan instructs: add the delivery's changeset before the first gate run
    → /check and /check-fix name the same rule in their failure guidance
    → doc/guides/change-lifecycle.md states the same order in exactly one sentence inside `### 6) delivery` (not in the `**Delivery mode**` block)
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The release-integrity suite: its documentation-only escape and its TC-RELEASE-001 exactly-one-changeset rule, reconciled with the shared classification.
- A new fast pre-check executable, with a pure classification core and a CLI entry that reports the three-way exit contract.
- The wiring that runs the pre-check before the battery in the delivered battery runner and in the aggregate gate chain.
- The lifecycle guidance in the delivery-phase agent prompt, the plan and gate commands, the generated Claude plugin, and the human-readable lifecycle guide.
- The current-truth documentation reconciliation implied for the release-suite and gate surfaces (authored in phase 7, not by this specification).

### 7.2 Out of Scope

- `[OUT]` The changesets fixed group, its five-package membership, and the minor-level policy.
- `[OUT]` The pre-existing byte-identity guarantee over changesets already on the base; it is preserved, not changed.
- `[OUT]` GH-424's duration report and affected-file selection (delivered on the base; TDR-0081 stays its record).
- `[OUT]` CI job topology beyond the pre-check riding an existing aggregate invocation.
- `[OUT]` Any new dependency, and any lockfile change.
- `[OUT]` A changeset-shape validator inside the pre-check (shape stays the suite's rule).
- `[OUT]` A general-purpose release-policy engine, or a configurable boundary per repository.
- `[OUT]` Changing `@runner` into a decision-making surface.

### 7.3 Deferred / Maybe-Later

- Extending the pre-check to name the *intended* changeset filename convention (today the delivery chooses its own name, and the suite derives it from the diff).
- A pre-check summary inside the affected-tests declaration output, so a lane sees the release classification beside its affected test files.
- A machine-readable classification mode for external review tooling.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

N/A — this change adds no HTTP surface. The executable contract of the new pre-check is stated under F-2 and quantified under section 9.

### 8.2 Events / Messages

N/A — no event or message contract is added. The pre-check's human-readable verdict and the suite's failure message are the only outputs; both are specified under F-2 and F-5 and bounded under NFR-3.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | Documentation-only class table (DOC-1 … DOC-5) | The enumerable boundary: five path classes exempt from a changeset, each with its justification; the default for every unlisted path is "changeset required" |
| DM-2 | Classification outcome | One of `documentation-only`, `release-affecting`; with the changed-path set, the releases-affecting subset, and the count of changesets added against the base |
| DM-3 | Pre-check verdict | One of `satisfied`, `missing-changeset`, `cannot-classify`; carries the exit code, the bounded path list, and the remedy text |
| DM-4 | Base anchor | The merge base of the configured base branch and `HEAD`, used by both the suite and the pre-check so the two surfaces classify the same diff |

The class table is a contract, not configuration: it is the single statement of what a documentation-only delivery is, and a future change to it is a change to this contract.

### 8.4 External Integrations

N/A — the pre-check reads only local git metadata and local file paths. No network, no vendor API, no credential.

### 8.5 Backward Compatibility

- The pre-check is a new surface; no existing consumer depends on its absence.
- The release suite's *pass* outcomes are unchanged: a delivery with one valid changeset still passes, and a documentation-only delivery still passes.
- The change intentionally makes one previously-passing state fail: a release-affecting delivery with no changeset. Under the current code a delivery whose release-affecting edits lie outside `packages/` would pass silently; under this change it fails by name. That is the defect being fixed, and it is the only verdict change.
- The pre-check's core is shared with the suite, so any future boundary change lands in one place rather than two.
- **Disclosed exit-code semantic change.** On the two wired surfaces, a `missing-changeset` answer stops the run with exit 1 before any test process is spawned, so exit 1 there now also reports "a gate precondition failed and no test ran". The battery runner's own documented pre-spawn refusal code (2) keeps its existing meaning for its existing refusals, and the pre-check's `cannot-classify` propagates as 2. The runner's module docstring and its stated exit contract are updated in the same change to say exactly this, so the code and its documentation cannot disagree at review.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Pre-check latency | Under 1 000 ms on every measured invocation on the reference host — defined as the host that runs the lane's gate battery (a developer host, or a CI runner when the lane's gate step runs there). The measured surface is one spawned pre-check process on a missing-changeset case, not the in-suite assertion and not a battery run: one warm-up invocation (a script, not a compiled artifact — no build runs before or during the measurement), then three timed invocations of the same missing-changeset case; the median and every one of the three samples is < 1 000 ms, and all three values are recorded with the verdict. The bound attaches to the pre-check invocation only; a CI runner's own measurement is recorded as evidence and never becomes a second, wider contract, and no per-run tolerance widens this one |
| NFR-2 | Determinism and hermeticity | Two runs over the same tree and base produce byte-identical output; 0 network calls; 0 file writes; 0 build spawns; 0 test-runner spawns; local git reads only |
| NFR-3 | Bounded output | At most 10 offending paths listed, then a `+N more` tail; total message ≤ 2 KiB; no absolute path, no clock, no environment value in the output |
| NFR-4 | No false documentation-only pass | 0 cases in which a delivery with at least one release-affecting path and no changeset is classified documentation-only, across the class table, an unknown-path case, and mutation probes over the classifier |
| NFR-5 | No false failure on documentation-only deliveries | 0 documentation-only deliveries (DOC-1 … DOC-5, including testkit-only) that require a changeset |
| NFR-6 | Ordering guarantee at the gate | The test process is spawned 0 times when the pre-check answers `missing-changeset` or `cannot-classify`, on both wired surfaces |
| NFR-7 | Verdict preservation of the battery | The battery's own pass/fail outcome and exit code are unchanged for a satisfied pre-check; a green battery stays green, a red one stays red |
| NFR-8 | Dependency and lockfile integrity | 0 new dependencies; unchanged lockfile; the pre-check uses the runtime and libraries already pinned |
| NFR-9 | Prompt and documentation consistency | 100% of the `.opencode/**` edits are reflected in the regenerated plugin in the same change; the prompt, help, prompt-conformance, and doc-conformance checks are green |
| NFR-10 | Release-metadata integrity | 0 edits to any pre-existing changeset; `.changeset/install-lifecycle-minor.md` remains byte-identical; exactly one changeset is added by this change, listing the five fixed-group packages at `minor` |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- The pre-check's verdict is observable in the lane's captured gate log: the satisfied line names the classification and the changed-path count; the missing-changeset line names the count and the bounded paths; the cannot-classify line names the precondition and the remedy.
- No metric or event store is added. The observable is the command's output and exit code in the existing runner log under the repository scratch log root, plus the suite's failure message when the battery runs.
- A lane's gate evidence records which verdict the pre-check returned, so a later audit can distinguish "no changeset was needed" from "the check did not run".

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | A wall-clock assertion flakes on a loaded CI host | M | M | Warm the pre-check once (a script invocation, no build), then time three invocations of the same missing-changeset case and assert the median and every sample under 1 000 ms; record all three values on failure, so a loaded host is visible in the evidence instead of masked by a widened bound | A pathological host can still push a sample over the bound; the three recorded values name the cause and the fix is to re-measure on the reference host, never to widen the contract |
| RSK-2 | The boundary misclassifies in the dangerous direction (a release-affecting delivery passes as documentation-only) | H | L | Exhaustive allowlist with default-requires; an unknown-path case and mutation probes over the classifier; the class table is a reviewed contract | A future path class is added to the wrong side; review of DM-1 is the control |
| RSK-3 | The boundary misclassifies in the safe-but-annoying direction (a documentation-only delivery is asked for a changeset) | M | L | Every declared class carries a positive fixture, including testkit-only and `.changeset`-only; the message names the remedy | A documentation class added later without a fixture fails the boundary suite, which is the intended loud failure |
| RSK-4 | Prompt and guide drift: `.opencode/**` edits land without a regenerated Claude plugin, or the human guide contradicts the prompts | M | M | Regenerate the plugin in the same change; the plugin-current CI check and the doc/prompt conformance checks are the gate | A later prompt edit can re-introduce drift; the checks catch it at that change |
| RSK-5 | Doc-conformance phrase pins reject the new wording | L | M | Update the pinned phrase table and the affected reference pages in the same change; run the conformance checks before the delivery phase closes | None material; the checks are deterministic |
| RSK-6 | The pre-check is wired somewhere lanes do not actually run, so the ~28-minute failure recurs | H | M | Wire at both the battery runner's pre-spawn seam and the aggregate chain step; a test asserts the child is not spawned on a missing changeset on both surfaces | A custom prompt that runs the test step outside both surfaces bypasses it; the suite still catches the delivery, slowly |
| RSK-7 | Base-relative diff subtleties after a sync merge produce a wrong classification | M | M | Both surfaces anchor on the merge base of the configured base and `HEAD`; a case covers a base that advanced after the branch was cut | An unusual history shape (a rewritten base) can still confuse a diff; the remedy path names the base |
| RSK-8 | Exit 2 (`cannot-classify`) blocks a host that has not fetched the base | M | L | The message names the one-fetch remedy and the configured base; the lane is provisioned at the base tip so the base resolves in the normal case | A host with no reachable base cannot start the battery until it fetches; recorded as a declared consequence |
| RSK-9 | This change's own delivery hits the failure it fixes (release-affecting edits before its changeset) | L | H | Add the change's changeset at the start of delivery, before the first gate run | None if the order is followed; the pre-check names it immediately if it is not |

## 12. ASSUMPTIONS

- **A-1**: In a lane and on the reference host the configured base branch resolves locally (the lane is provisioned at the base tip; the base is `origin/main-tools`, matching the suite's current anchor and `.changeset/config.json`'s `baseBranch`).
- **A-2**: The delivered battery runner owns the single test spawn for the aggregate test step, so one pre-spawn step reaches every aggregate path that runs the battery.
- **A-3**: `.opencode/**`, `.ados-claude/**`, `.ai/rules/**`, `scripts/**`, `tools/**`, `tests/**` and root build/CI configuration are delivered, executing content of the product rather than description of it; this is why they sit on the "requires a changeset" side.
- **A-4**: The reference host's measurement is representative of a developer host within the measurement contract stated in NFR-1.
- **A-5**: The release suite keeps its delivered base-relative role because the ticket requires it to distinguish the two states at the gate moment; the tension with the testing rule's preference for tree invariants over moving-base diffs is recorded in RSK-7 and in the phase-7 reconciliation, and the classification boundary is expressed once so the rule itself does not live in two places.
- **A-6**: The changeset file name remains the delivery's own choice (the suite derives it from the diff); the pre-check does not pin a name.
- **A-7**: `packages/testkit/**` remains private and excluded from release, so its exemption stays correct for the life of this change.
- **A-8**: No consumer outside the repository reads the release suite's raw assertion payload at line 145; the message shape is free to change.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | The delivered changesets authority (`.changeset/config.json`, the fixed-group check) | Read-only: the class table and the remedy text cite the five-package fixed group and the private-package flags |
| Depends on | The delivered release suite and its TC-RELEASE-001 rule | Read-only input to F-5; the suite is reconciled, not replaced |
| Depends on | The delivered gate battery and its runner | The pre-spawn seam is where F-3's first wiring point lives; TDR-0081 is referenced, never re-delivered |
| Depends on | The delivered aggregate `check` chain | F-3's second wiring point |
| Depends on | The delivery-phase prompts, the plan and gate commands, and the lifecycle guide | F-4's surfaces; any `.opencode/**` edit requires the plugin regeneration |
| Depends on | A resolvable base branch at pre-check time | Recorded as A-1 and RSK-8 |
| Blocks | Nothing outside this change | — |

## 14. OPEN QUESTIONS

| ID | Question | Context | Status |
|----|----------|---------|--------|
| OQ-1 | Whether the classification boundary warrants a durable decision record | Resolved as yes in DEC-1 and DEC-6; the record is authored in the delivery-planning phase using the next free identifier read from `doc/decisions/00-index.md` | Resolved — no decision needed |
| OQ-2 | Whether the release suite should later move the branch-diff assertion to a PR-time gate, per the testing rule's preference | Out of scope: this change keeps the delivered suite's role (A-5) and fixes its inference; a future change may re-home it | Deferred — not blocking |

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | **Docs-only boundary**: an exhaustive allowlist of five documentation-only classes (DOC-1 `doc/**`; DOC-2 top-level prose `README.md`/`AGENTS.md`/`CLAUDE.md`; DOC-3 `.ai/memory/**`; DOC-4 `.changeset/**`; DOC-5 `packages/testkit/**`), with every unlisted path requiring a changeset. The line is "describes versus directs": documentation describes the product; prompts, rules, scripts, tests, tools, CI and build configuration direct what it executes and therefore require a release note. This resolution is the answer to the open typed decision "define the docs-only boundary" due at this phase. Options considered and rejected: (a) keep `packages/**` (minus testkit) as the only requiring class — rejected because it silently exempts exactly the release-affecting deliveries that are delivered practice-shipped with a changeset (`scripts/**`, `.opencode/**`, `.ai/rules/**`, `tests/**`, root configuration); (b) "everything outside `doc/` requires" — rejected because it demands a release note for top-level prose and `.ai/memory`, and would drop the testkit exemption; (c) classify by file extension — rejected as non-enumerable and wrong for extension-less tools and for templates. The chosen boundary cannot produce a false docs-only pass for a delivery that edited release-affecting surface because the default is "requires": a path is exempt only by an explicit, reviewed class match, and an unknown path is release-affecting. | G-1, G-5, NFR-4; the boundary is the contract two surfaces share, and the rejected options each fail the false-pass test or introduce false failures | 2026-12-02 |
| DEC-2 | The pre-check and the release suite share one classification core and one base anchor (the merge base of the configured base and `HEAD`) | Two independent implementations of one boundary drift; one core makes disagreement impossible, and one anchor makes the two surfaces classify the same diff (G-5, DM-4) | 2026-12-02 |
| DEC-3 | The pre-check's exit contract is 0 satisfied / 1 missing-changeset / 2 cannot-classify, and `cannot-classify` is never a pass | Mirrors the repository's established gate convention for a gate that cannot verify (the pre-PR range lint's `ERROR`), and prevents "could not evaluate" from being read as "satisfied" | 2026-12-02 |
| DEC-4 | Wiring points are the battery runner's pre-spawn seam and a step in the aggregate `check` chain before the test step; CI inherits through the existing job | Covers both the lane that runs `pnpm test` and the lane that runs the aggregate, without a second test execution and without touching CI topology (NG-4, NFR-6) | 2026-12-02 |
| DEC-5 | The lifecycle surfaces are the delivery-phase agent prompt, `/run-plan`, `/check`, `/check-fix`, and the `### 6) delivery` section of the human lifecycle guide (not the guide's `**Delivery mode**` block); `@runner` is not a guidance home | These are the surfaces a lane reads before and during its first gate run; a neutral executor must not acquire a decision about release metadata (F-4) | 2026-12-02 |
| DEC-6 | A durable decision record (TDR) **is** warranted for the docs-only boundary, authored in the delivery-planning phase by `@decision-advisor` using the next free identifier read from `doc/decisions/00-index.md` (never a guessed id; the register's highest record on 2026-12-02 is TDR-0082, so the next free is expected to be TDR-0083, and the plan must re-read the index at authoring time because a merge can bring a newer record). Rationale: the boundary is a durable, repo-wide release-policy contract that sets precedent for every future delivery, it chooses among mechanisms that look interchangeable, and it changes what a gate fails on. The specification's DEC-1 remains the binding resolution this change is judged against; the TDR records the durable policy and its consequences. The record is authored against the plan revision current at its authoring commit, and the plan's own revision log is the authority for any later revision — the TDR's citation of a plan version is therefore accurate as of its authoring commit and is not a statement about the plan's final revision. | Precedent-setting, cross-cutting, and hard to reverse silently; the same class of change for which the delivered TDR-0081 was authored for one gate-tooling decision | 2026-12-02 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| Release-integrity suite (the TC-RELEASE-001 block and its documentation-only escape) | Updated — consumes the shared classification; reports the missing-changeset verdict |
| New fast changeset pre-check (a pure classification core plus a CLI entry) | New |
| Delivered gate battery runner (the aggregate test step's single spawn) | Updated — pre-spawn pre-check step |
| Aggregate `check` chain in the root manifest | Updated — one pre-check step before the test step |
| Delivery-phase agent prompt (`.opencode/agent/coder.md`) and the generated Claude plugin | Updated — the add-the-changeset-first rule; plugin regenerated in the same change |
| Plan and gate commands (`/run-plan`, `/check`, `/check-fix`) | Updated — the ordering rule and the failure guidance |
| Human-readable lifecycle guide (`doc/guides/change-lifecycle.md`, `### 6) delivery` section) | Updated — exactly one sentence inside that section; the guide's `**Delivery mode**` block is unchanged |
| Release-integrity and gate current-truth specs, and the agent/command spec | Reconciled in phase 7 (not by this specification) |
| Changesets fixed group, pre-existing changesets, lockfile, dependencies | Unchanged |

## 17. ACCEPTANCE CRITERIA

**Classification and fast failure (F-1, F-2)**

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** a delivery whose changed paths include at least one path outside the documentation-only classes and which has added no changeset against the base, **when** the pre-check runs, **then** it exits non-zero and its output names that a changeset is missing, the count and a bounded list of the release-affecting paths, and the remedy, and the invocation-to-output wall-clock time is under one second on the reference host defined in NFR-1 (the host that runs the lane's gate battery, measuring the spawned pre-check process alone), measured as one warm-up invocation followed by three timed invocations of the same missing-changeset case in which the median and every one of the three samples is under one second. | F-1, F-2, NFR-1 |
| AC-F1-2 | **Given** a delivery whose changed paths are all inside the documentation-only classes and which has added no changeset, **when** the pre-check runs, **then** it exits 0 and reports the delivery as documentation-only (no changeset required). | F-1, F-2 |
| AC-F1-3 | **Given** a delivery whose only changed path is `packages/testkit/**`, **when** the pre-check runs, **then** it exits 0 and reports the delivery as documentation-only. | F-1 |
| AC-F1-4 | **Given** a delivery that added exactly one changeset and changed at least one release-affecting path, **when** the pre-check runs, **then** it exits 0 and reports the delivery as satisfied. | F-1, F-2 |
| AC-F1-5 | **Given** a changed path that matches no declared documentation class (an unknown path), **when** the classification core evaluates it, **then** it is release-affecting, and a mutation of the classifier that would exempt it is caught by the boundary suite. | F-1, NFR-4 |
| AC-F2-1 | **Given** a delivery that changed release-affecting surface and added no changeset, **when** the release suite's TC-RELEASE-001 runs, **then** it fails with the missing-changeset verdict naming the missing changeset and its remedy, and not with a bare list of changed paths. | F-2, F-5, NFR-3 |
| AC-F2-2 | **Given** a delivery that changed release-affecting surface and added exactly one valid changeset, **when** the release suite runs, **then** the exactly-one, no-modification, five-package-minor, non-empty-body, and byte-identity guarantees all hold, and `.changeset/install-lifecycle-minor.md` is byte-identical. | F-5, NFR-10 |
| AC-F2-3 | **Given** a delivery that changed only documentation-class paths and added no changeset, **when** the release suite runs, **then** every TC-RELEASE-001 arm and the shape arm pass without requiring a changeset. | F-1, F-5 |
| AC-F2-4 | **Given** an invocation whose base reference cannot be resolved, whose working directory is not a repository, or which carries a malformed argument, **when** the pre-check runs, **then** it exits 2 with a message naming the precondition and the remedy, and the verdict is never rendered as satisfied. | F-2, NFR-3 |

**Wiring ahead of the battery (F-3)**

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F3-1 | **Given** a missing changeset, **when** the aggregate test entry runs through the battery runner, **then** the pre-check answers before the test process is spawned, the test process is spawned zero times, and the run exits with the pre-check's exit code and message. | F-3, NFR-6 |
| AC-F3-2 | **Given** a missing changeset, **when** the aggregate gate chain runs, **then** the pre-check step fails before the test step and the chain stops with the pre-check's exit code and message. | F-3, NFR-6 |
| AC-F3-3 | **Given** a satisfied pre-check, **when** the battery runs, **then** exactly one test process is spawned and the battery's pass/fail outcome and exit code are unchanged from current behaviour. | F-3, NFR-7 |

**Lifecycle guidance (F-4)**

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F4-1 | **Given** the delivered prompt and documentation surfaces, **when** a lane reads the delivery-phase agent prompt, `/run-plan`, `/check`, `/check-fix`, or the `### 6) delivery` section of the human lifecycle guide, **then** each states that the delivery's changeset is added before its first gate run, the guide carries that statement exactly once inside `### 6) delivery` and not in its `**Delivery mode**` block, and the generated Claude plugin carries the same instruction as its `.opencode` source. | F-4, NFR-9 |

**Determinism and hermeticity (F-2, F-5)**

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F5-1 | **Given** an unchanged tree and base, **when** the pre-check runs twice, **then** both runs produce byte-identical output and the same classification, that classification is independent of the order in which the changed paths are presented, and both runs perform no network access, write no file, and spawn no build or test runner. | F-2, NFR-2 |

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- **Order.** The change's own changeset and the boundary decision record come first, before the first gate run (F-6, DEC-6). Implementation then proceeds in the plan's declared order, which is the authoritative sequence: (1) release intent and the boundary decision record; (2) the classification core; (3) the fast pre-check CLI; (4) the release suite's adoption of the shared core; (5) runner wiring at the battery runner's pre-spawn seam; (6) aggregate wiring and the aggregate re-pins; (7) the lifecycle guidance with the generated plugin; (8) verification, spec-reconciliation scope, and handover. Adoption (4) deliberately precedes both wiring points (5, 6) so the shared verdict vocabulary and its cases exist before any wiring case observes them. This specification and the plan agree on that sequence; the plan's phase declaration governs if the two are ever read differently.
- **Merge strategy.** One change branch against `main-tools`, one pull request, normal review; no feature flag is needed because the change is a gate precondition that names its own remedy.
- **Communication.** The audience is internal: developers and lanes running the aggregate gate. The message is that the release gate now says "you forgot the changeset" instead of failing on a path list, and that a documentation-only delivery still needs nothing.
- **Adoption.** No consumer migration. The change is a repository gate improvement; the product's shipped command inventory and its reference pages are untouched.
- **Rollback.** A single revert removes the pre-check, its wiring, the suite's adoption, and the guidance together. No data is migrated, so no cleanup is needed. The change's own changeset is removed with the revert.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

N/A — no persisted data, schema, or seed is touched.

## 20. PRIVACY / COMPLIANCE REVIEW

N/A — the pre-check reads local git metadata and local file paths only. It emits repository-relative paths, which are already public repository content; it emits no content of any file, no absolute host path, no environment value, and no credential. No personal data is processed.

## 21. SECURITY REVIEW HIGHLIGHTS

- **No new credential or network surface.** The pre-check performs local git reads only; it cannot exfiltrate and has no remote.
- **No execution of untrusted content.** It classifies path strings; it never reads a file's body for classification and never evaluates it.
- **No write path.** It writes nothing, so it cannot be used to mutate a tree in a gate.
- **Bypass surface.** The change deliberately adds no override flag to skip the pre-check; the remedy is always to add the changeset or to resolve the base. This keeps the gate from acquiring a quiet bypass.
- **Output boundedness** (NFR-3) prevents a hostile or accidental path population from producing an unbounded log.

## 22. MAINTENANCE & OPERATIONS IMPACT

- **The class table is a maintained contract.** Every new top-level area of the repository must be placed on one side of the boundary, exactly as the affected-tests map is maintained. The default ("requires") means a forgotten placement fails loudly rather than silently exempting.
- **One place to change.** Because the boundary lives in one shared core, a future boundary change is one reviewed edit plus its fixtures, not two implementations in sync.
- **The suite keeps its existing maintenance burden.** The pre-existing byte-identity guarantee stays as delivered; pre-existing changesets remain untouched by this change.
- **Operational effect for lanes.** A release-affecting delivery fails fast and cheaply *at the pre-check* instead of after a full battery; the ~28-minute battery cost is paid only by deliveries that can pass the precondition. The lane's time-to-verdict, however, also includes whatever the invoking chain runs before the pre-check — a build under `pretest`, and under the aggregate chain lint, format, and typecheck with their build — so the improvement is the battery it prevents, not a sub-second lane wait.
- **Declared residual: lane time-to-verdict is not the one-second bound.** The under-one-second contract is the pre-check invocation alone. On the aggregate path the pre-check step runs after the build, lint, format, and typecheck steps, and on the direct test path after the `pretest` build, so minutes can pass before the verdict is printed even though the battery never starts. This change deliberately does not reorder those steps; reordering them is a separate decision for the aggregate chain's owners, and no step is claimed to be faster than it is.
- **Declared residual.** A lane running the test step outside both wired surfaces still reaches the slow failure; the suite remains the backstop (RSK-6).

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Changeset | A markdown file under `.changeset/` declaring the release intent for the fixed group of packages; the repository's delivered changesets list the five publishables at `minor`. |
| Fixed group | The changesets configuration that versions `core`, `adapters`, `cli`, `mcp`, and `opencode` on one shared version line; `testkit` is excluded. |
| Documentation-only delivery | A delivery whose every changed path is inside one of the declared documentation-only classes (DOC-1 … DOC-5) and which therefore needs no changeset. |
| Release-affecting path | Any changed path not inside a declared documentation-only class; it requires a changeset. |
| Changeset pre-check | The new fast executable that classifies a delivery and answers satisfied / missing-changeset / cannot-classify before the battery starts. |
| Gate battery | The aggregate Bun test step of the repository's check chain, the ~28-minute step this change keeps a lane from wasting. |
| Base anchor | The merge base of the configured base branch and `HEAD`; both the suite and the pre-check classify the diff against it. |
| TC-RELEASE-001 | The release suite's exactly-one-new-five-package-minor-changeset rule, including the documentation-only escape this change replaces. |

## 24. APPENDICES

### A. The classification table as a decision surface

| Changed path | Class | Changeset required |
|---|---|---|
| `doc/spec/features/feature-privacy-guard.md` | DOC-1 | No |
| `doc/changes/2026-12/<folder>/chg-GH-423-spec.md` | DOC-1 | No |
| `README.md` | DOC-2 | No |
| `AGENTS.md` | DOC-2 | No |
| `.ai/memory/agents/spec-writer/README.md` | DOC-3 | No |
| `.changeset/gh-423-release-gate-docs-only-minor.md` | DOC-4 | No (it is the changeset) |
| `packages/testkit/src/index.ts` | DOC-5 | No |
| `packages/core/src/branding/index.ts` | release-affecting | Yes |
| `tests/checks/privacy-release.test.ts` | release-affecting | Yes |
| `scripts/gate/battery-durations.ts` | release-affecting | Yes |
| `.opencode/agent/coder.md` | release-affecting | Yes |
| `.ai/rules/testing-strategy.md` | release-affecting | Yes |
| `.github/workflows/ci.yml` | release-affecting | Yes |
| `package.json` | release-affecting | Yes |
| any path matching no class (unknown) | release-affecting | Yes |

### B. Why the rejected boundaries fail the false-pass test

- **Only `packages/**` (minus testkit) requires.** A delivery editing `scripts/`, `.opencode/**`, `.ai/rules/**`, `tests/**`, or root configuration and adding no changeset passes as documentation-only — the exact silent behaviour this change exists to remove.
- **Everything outside `doc/` requires.** A prose edit to `README.md` or a memory entry demands a release note, and the delivered testkit exemption would have to be re-argued; false failures erode trust in the gate as surely as false passes.
- **Classify by file extension.** Extension-less tools, templates, and generated plugin files make the rule unreliable, and an enumeration by extension is not a reviewable contract.

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-02 | `@spec-writer` | Initial specification for GH-423: root cause with line evidence, the enumerable documentation-only boundary (DEC-1), the pre-check's three-way verdict and bounded message, the two wiring points, the lifecycle ordering rule, the release-suite adoption, and the request for the durable boundary record (DEC-6). |
| 1.1 | 2026-12-02 | `@spec-writer` | Specification-phase gap corrections found by test-plan authoring: (1) F-1 now states deletion and rename semantics — a deletion is classified at its deleted path, and a rename contributes both endpoints (or a deletion plus an addition), so a rename across the boundary cannot pass as documentation-only; (2) Appendix A no longer names a non-existent `scripts/checks/privacy-release.test.ts` and names the release suite at its real path, `tests/checks/privacy-release.test.ts`; (3) path-order independence is now stated in AC-F5-1. The acceptance-criteria count stays 14; no contract, AC id, DEC, NFR, figure, or latency bound changed. |
| 1.2 | 2026-12-02 | `@spec-writer` | DoR iteration 1 (`NOT_READY`) corrections against the specification: (1) every site that names the human guide's window — F-4, AC-F4-1, section 16, Flow 5 — now names the `### 6) delivery` section and states the sentence lands exactly once inside it, with the guide's `**Delivery mode**` block explicitly excluded as a home; (2) section 8.5 discloses the exit-code semantic change (on the wired surfaces exit 1 now also reports "a gate precondition failed and no test ran", `cannot-classify` propagates as 2, and the runner's docstring and stated exit contract are updated in the same change); (3) "reference host" is defined in NFR-1 and AC-F1-1 — the host that runs the lane's gate battery, measuring one spawned pre-check process — so a CI runner's figure is evidence, not an implicit second bound; (4) section 18 now states the plan's phase order as authoritative (changeset and decision record first, then core, CLI, suite adoption, runner wiring, aggregate wiring, guidance, verification) with adoption deliberately before wiring; (5) DEC-6 and the authoring guidelines record that the TDR is authored against the plan revision current at its authoring commit, the plan's revision log being the authority thereafter; (6) section 22 declares the residual that the lane's time-to-verdict includes the invoking chain's build, lint, format, and typecheck, and the KPI row is qualified to the pre-check invocation alone; (7) the TDR's plan-version citation is recorded as the record's, not this specification's; and (8) the DoR critical finding against the pin count: section 18's order item (6) no longer says "the four re-pins" but "the aggregate re-pins", because the aggregate is pinned by six assertions across five suites (gate-wiring-invariants, privacy-ci-wiring, ci-checks' main literal and its GH-422 block, license-ci-binding, milestone-gate) — the spec carries no count of that population. Acceptance criteria stay 14; the latency bound, DEC-1, and every other contract are unchanged. |

---

## AUTHORING GUIDELINES

This specification was written from the planning-session context and the repository's current truth on the change branch at `db6529f74`. The root cause was read directly from the release suite (lines 133–227, with the escape at 136–147 and the assertion at 145), the changesets authority from `.changeset/config.json` and the fixed-group check, and the wiring surfaces from the root manifest's check chain and the delivered battery runner. The lifecycle surfaces were read from the delivery-phase agent prompt, the plan and gate commands, and the human lifecycle guide; the delivered GH-424 changeset and TDR-0081 were read to confirm that the duration work is already delivered and must not be re-delivered. The boundary decision (DEC-1) resolves the open typed decision due at this phase; the option set, the rejected alternatives, and the reason the chosen boundary cannot produce a false documentation-only pass are stated in DEC-1 and Appendix B. A TDR is requested (DEC-6) because the boundary is a durable release-policy contract; the record is not authored here, and its identifier must be read from the decision index at authoring time. The record is authored against the plan revision current at its authoring commit; the plan's revision log, not the record's citation, is the authority for later revisions.

Deliberately absent: any implementation task list, file-level instruction, or code change. The specification states components, contracts, and observable outcomes only.

## VALIDATION CHECKLIST

- [x] `change.ref` matches provided `workItemRef` (`GH-423`)
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] `change.milestone` is the tracker milestone title verbatim and equals the pm-notes value ("M4: Jaiship-native delivery")
- [x] All sections present in order (1–25 + guidelines + checklist)
- [x] ID prefixes consistent and unique (F-, AC-, NFR-, RSK-, DEC-, DM-, OQ-)
- [x] Acceptance criteria reference at least one F-/NFR- ID and use Given/When/Then
- [x] NFRs include measurable values
- [x] Risks include Impact & Probability
- [x] No implementation details (no step-by-step tasks, no code-level instructions)
- [x] No content duplicated from linked docs; TDR-0081 and GH-424 are referenced, not restated
- [x] Front matter validates per the front-matter rules
