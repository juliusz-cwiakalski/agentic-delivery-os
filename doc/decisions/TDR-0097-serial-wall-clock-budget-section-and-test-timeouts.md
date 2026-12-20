---
id: TDR-0097
decision_type: tdr
status: Proposed
created: 2026-12-20
decision_date: null
last_updated: 2026-12-20
summary: "GH-615: the repository gate battery runs its declared wall-clock budget suites in one final serial child after a main child excludes them, and every test under the test tree that spawns a process or invokes a build declares its own explicit per-test timeout, enforced by a tree-scanning check with a planted negative control; bunfig.toml is unchanged. The declared list holds daemon-foreground-stop-latency, projects-performance and dispatch-parity-battery; every declared value is preserved and a new declaration is at least 30 000 ms. The section removes the battery's own contribution to a wall-clock verdict and does not close the verdict to the host: these suites wait on a real clock or run long in-process, which TDR-0096 bounds to pure folds, so their verdicts stay sensitive to sibling lanes (#582) and to each budget's own margin. Measured on Bun 1.4.4: bun test already runs files one at a time, so the section's isolation is a fresh process after the main child exits and --max-concurrency=1 binds only concurrent tests; a [test] timeout key in bunfig is ignored while the CLI --timeout is honoured; --path-ignore-patterns replaces bunfig's pathIgnorePatterns and takes one glob per occurrence, so the main child must carry the three bunfig patterns beside the declared suites; and a child runs its named files in sorted order, so the declared order is an order of declaration, not of execution. No budget is widened, no test is skipped, and no record is amended or superseded. It is Proposed and the owner accepts it at the GH-615 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "the repository gate battery's execution shape: the `pnpm check` test step's children, the declared wall-clock budget section, and the per-test timeout rule for tests that spawn a process or invoke a build"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "Between 2026-11-19 and 2026-12-16 eight changes' gate notes record a red aggregate on unchanged code: four at a 250 ms budget with about 15 ms of headroom, three at a 60 s timeout or a 500 ms floor, one with twelve failures at the runner's 5 s default. Each was answered by a rerun of a 17- to 74-minute battery or by a timeout lifted off the tree. After this decision a test that spawns is bounded by a number in the tree, a failed bound names its three numbers, and the declared budget suites run after the battery's own work is over."
customer_impact: "A developer or a lane running `pnpm check` reads, on a failed bound, the measured value, the budget and the declared timeout, and can tell a product regression from a slow host from a hang. The battery's report lists every test file once, with the declared budget suites in its final section."
classification:
  domains: [testing, build-tooling, gate-integrity, ci, developer-experience]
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
  driver: "@decision-advisor (the PM's brief and contract OQ-01's accepted default route the serial wall-clock section and the per-test timeout policy here; this record)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-615 pull-request review; AI does not accept this R2 record and grants no authority until then"
  contributors:
    - "@pm (the GH-615 ticket intake and the brief that fixes the decision and its boundaries)"
    - "@contract-author (contract revision 2: DEC-01 to DEC-06, OQ-01 to OQ-03, AC-01 to AC-06, VFACT-01 to VFACT-13, PROOF-01 to PROOF-06)"
    - "@decision-advisor (repository analysis over the battery runner, the three suites, eight changes' gate notes, TDR-0081 and TDR-0096, and eight probes executed on the pinned runtime; this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-615 pull-request review)"
  performers:
    - "GH-615 PH-01 (the declared serial section and its pins), PH-02 (the timeout declarations and the tree-scanning check), PH-04 (the daemon latency diagnostics), PH-05 and PH-06 (the four pages, the doc-conformance pins and the changeset)"
    - "@pm (the contract revision that cites this record, and landing this record and its index row through the commit primitive)"
  informed:
    - "Developers and lanes running `pnpm check` in this repository: a test that spawns declares its own timeout, and the declared budget suites run in the battery's final section"
    - "Authors of a new test that spawns a process or invokes a build: the check fails naming the test until it declares a timeout"
    - "The GH-575 timing-budget family and #582 (the cross-lane battery limit): the declared suites' verdicts stay the host's until those decide"
ai_assistance:
  used: true
  roles: [repository-analyst, option-generator, critic, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A declared budget suite goes red on unchanged code inside the serial section at a host load the pages name as admissible: the suite's own margin is re-decided on its merits, and the section is not widened to hide it."
  - "#582 lands or the cross-lane battery limit is re-decided: the declared suites' verdicts are re-read under the bounded load and this record's residual is restated."
  - "The GH-575 family proposes to convert TC-PROJ-037, TC-PARITY-003 or TC-DAEMON-121: that change cites TDR-0096 and this record and decides each budget's eligibility, because a waiting suite's budget is an elapsed-time property of the product."
  - "The pinned Bun version moves: the mechanics of D-1 are re-probed by execution before the section is trusted, because the ignore flag's replacement of the bunfig list, the one-glob-per-occurrence rule and the sorted execution order are observed behaviour, not documented contracts."
  - "A test that spawns is observed to time out at its declared value on an admissible host: the 30 000 ms floor is re-decided from the recorded slow-down ratio."
  - "PH-02's base-red scan reports a count or a helper-reach that the marker set cannot see: the check's rules are widened or its bound is restated."
  - "An elapsed-time assertion outside the declared list goes red in the main child: the list's membership rule, or a scan that finds elapsed-time assertions, is re-decided."
  - "A hard over-budget duration failure, or a battery that runs no suite the pages promise, is proposed: TDR-0081 C-4 and this record's C-1 are re-decided together."
links:
  # TDR-0096 was the last record in doc/decisions/00-index.md when this record
  # was authored, so the next free TDR number is TDR-0097.
  related_changes: ["GH-615", "GH-591", "GH-424", "GH-346", "GH-350", "GH-394", "GH-438", "GH-532", "GH-568", "GH-571"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/spec/features/feature-quality-gates-and-pr.md"
    - "doc/spec/features/feature-peak-pausing.md"
    - "doc/spec/nonfunctional.md"
    - "doc/spec/features/feature-verify-gates.md"
    - ".ai/rules/testing-strategy.md"
    - "doc/changes/2026-12/2026-12-19--GH-615--gate-battery-wall-clock-budgets/chg-GH-615-contract.yaml"
    - "doc/changes/2026-12/2026-12-19--GH-615--gate-battery-wall-clock-budgets/chg-GH-615-pm-notes.yaml"
    - "doc/changes/2026-12/2026-12-16--GH-571--fresh-lane-provisioning-build-bound/chg-GH-571-pm-notes.yaml"
    - "doc/changes/2026-12/2026-12-16--GH-568--held-landing-budget-and-ci-waiver/chg-GH-568-pm-notes.yaml"
    - "doc/changes/2026-12/2026-12-15--GH-532--lifecycle-aware-soft-context-compaction/chg-GH-532-pm-notes.yaml"
    - "doc/changes/2026-12/2026-12-15--GH-438--verification-evidence/chg-GH-438-pm-notes.yaml"
  contracts:
    - "scripts/gate/battery-durations.ts"
    - "bunfig.toml"
    - "package.json"
    - "tests/behaviour/daemon-foreground-stop-latency.test.ts"
    - "tests/behaviour/projects-performance.test.ts"
    - "tests/conformance/dispatch/dispatch-parity-battery.test.ts"
    - "tests/behaviour/state-fence-wait.test.ts"
    - "tests/gate/gate-wiring-invariants.test.ts"
    - "tests/gate/battery-durations-run.test.ts"
  diagrams: []
  decisions: ["TDR-0081", "TDR-0094", "TDR-0096"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# TDR-0097: The Gate Battery Runs Its Declared Wall-Clock Budget Suites in One Final Serial Child, and Every Test That Spawns a Process or Invokes a Build Declares Its Own Timeout — The Section Removes the Battery's Own Load and Leaves the Verdict the Host's

> **Traceability.** Change GH-615 (milestone M6: Efficient change delivery), a `fix`. Contract revision 2's OQ-01 asks whether the serial wall-clock budget section and the per-test timeout policy are recorded beyond TDR-0096, and its accepted default routes them here on the PM's brief; no readiness round has run for this change at authoring. The record is written before any code of the change exists, from the contract (DEC-01, DEC-02, DEC-03, DEC-05, OQ-01 to OQ-03, NG-01 to NG-05, VFACT-01 to VFACT-13, PROOF-01, PROOF-02, PROOF-04), the PM's intake note, eight earlier changes' gate notes, TDR-0081 and TDR-0096, and this author's own reads and eight probes. Every line reference was read on 2026-12-20 at branch head `64b51697b`, where every product, test and page path outside the change folder is byte-identical to the base `b35cc5f44`. It is `Proposed`; `decision_date` stays null until the owner accepts it at the GH-615 pull-request review. The record decides; it delivers nothing.

## Context

**The gate.** The test step of `pnpm check` is `bun run scripts/gate/battery-durations.ts run`, preceded by `pretest`, which builds (`package.json:14,27`). The runner passes the changeset pre-check once, truncates the timing file, and spawns exactly one `bun test` child with `--timings=<scratch path> --update-timings` (`scripts/gate/battery-durations.ts:29,482,617-629`), then renders the per-file table (TDR-0081 D2). The gates page and the testing rule state that single child (`doc/spec/features/feature-quality-gates-and-pr.md:68,184`; `.ai/rules/testing-strategy.md:58-63`). `bunfig.toml`'s `[test]` carries `root`, `pathIgnorePatterns = ["tmp/**", "node_modules/**", "**/dist/**"]` and `preload`, and no timeout (`bunfig.toml:1-11`), so a test without its own declaration runs under Bun's 5 000 ms default.

**Bun 1.4.4, measured.** This author ran eight probes on the pinned runtime (References; the evidence table carries each). Four results shape this decision:

- A `[test] timeout` key in `bunfig.toml` is ignored, while the command-line `--timeout` is honoured (probe 1; the contract's VFACT-07 found the first).
- `bun test` runs test files one at a time in one process (probe 2); `--max-concurrency=1` changes nothing for files and serializes `test.concurrent` tests (probe 3).
- `--path-ignore-patterns` **replaces** `bunfig.toml`'s `pathIgnorePatterns` instead of extending it, and takes one glob per occurrence (probes 4 and 5).
- A second child's rows merge into the first child's timing file, and a red child still writes its row (probe 6).

**The three suites.** None of them spawns a process (a search over the three files): each is work that waits, or long work in one process.

- TC-DAEMON-121 starts the daemon's command function in-process, waits one real 20 ms tick, delivers SIGTERM and measures against the delivered real clock, whose cancellation split is a poll of at most 250 ms. It asserts a maximum cancellation of 250 ms and a maximum stop of 1 000 ms over five samples, prints the samples as one JSON line and declares no timeout (`tests/behaviour/daemon-foreground-stop-latency.test.ts:2-9,83,104,127,131-132`). At a load average of about 6 on 16 CPUs it measures 232.64 to 234.86 ms: about 15 ms, 6 per cent, under its budget (probe 7).
- TC-PROJ-037 asserts p95 at most 500 ms for text and json, 4 000 ms at 200 entries and 10 ms for maintenance, under a positional 120 000 ms timeout (`tests/behaviour/projects-performance.test.ts:54,93-94,104,147,202,230`).
- TC-PARITY-003 runs the full registry twice under a 60 000 ms timeout (`tests/conformance/dispatch/dispatch-parity-battery.test.ts:142-146,285`); its suite ran in 6.12 s alone at a load average of about 5 (probe 7).

TDR-0096 scoped its load-robust rule to pure in-process folds and left work that waits or spawns to a new decision (`doc/decisions/TDR-0096-load-robust-performance-gates.md:355,377`; contract VFACT-13). This is that decision, and it does not convert these suites: a daemon's stop latency is an elapsed-time property of the product, which process CPU time does not measure.

**The trigger.** Eight changes' gate notes record a red aggregate on unchanged code, and how each red was answered:

- TC-DAEMON-121 failed four times against its 250 ms budget on unchanged code, and passed when next run: 250.27 ms (`chg-GH-346-pm-notes.yaml:416-419,432-434`), 256.95 ms (`chg-GH-350-pm-notes.yaml:727-730`), 250.98 ms for one sample of five, with "base latency ~232ms vs the 250ms bound leaves ~7% headroom, thin under parallel load" (`chg-GH-394-pm-notes.yaml:826-829,842-846,854-855`), and 251.498 ms (`chg-GH-424-pm-notes.yaml:372-375`).
- TC-PROJ-037 failed at p95 651 ms against 500 ms in one aggregate and TC-PARITY-003 at its 60 s timeout in another, each passing in isolation (`chg-GH-532-pm-notes.yaml:70`); in one aggregate at load 10 to 18 TC-PARITY-003 timed out at 80 445 ms and "standalone under load 16.72 timed out at 110827ms" (`chg-GH-568-pm-notes.yaml:88`); elsewhere it "timed out at 60s in isolation, passing in ~141s once its explicit timeout was raised" (`chg-GH-438-pm-notes.yaml:136`).
- On a host at load about 32 "Bun's default 5s per-test timeout yields 12 failures", and a preflight rerun failed at the default "because the shared host exceeded Bun's 5s default timeout for TC-ECON-071; preflight's confined command environment drops BUN_OPTIONS" (`chg-GH-571-pm-notes.yaml:70,79`).
- The answers were reruns, `BUN_OPTIONS=--timeout=15000` and `=180000` (`chg-GH-532-pm-notes.yaml:70`; `chg-GH-571-pm-notes.yaml:82`), and accommodations "outside tracked files": a PATH `bun` wrapper exporting `BUN_OPTIONS=--timeout` and a preload raising every timeout to at least 900 s, while "the prior-identity hermetic guard spawns child suites with replaced env stripping BUN_OPTIONS" (`chg-GH-438-pm-notes.yaml:136`).

Each red turned the aggregate red for a change that had not touched the code under test, and on that host the bounds that actually ran were not the committed ones.

**The tree.** By lexical search on 2026-12-20, `tests/` holds 1 984 test files; 137 name a spawn API; 87 declare a per-test timeout (22 in the `{ timeout: n }` form, 71 in the positional third-argument form); 104 spawn-naming files declare none; 26 support files under `tests/`, not themselves tests, name a spawn API, so a test can spawn without naming one. No check asks the question, and no `packages/*/test/**` directory exists today.

**Why now.** TDR-0081's battery has had one child since GH-424. This change makes it two and adds the first rule about how a test is written that a check enforces. TDR-0096 settled the pure-fold half of the same problem on 2026-12-19 and named this half as a new decision. A rule about to bind every lane and every new test should be a decision somebody can cite, with its limits written down.

## Problem Framing (Clarified)

**Three decision questions.**

1. **Execution.** Where do suites whose verdict is an elapsed-time assertion over work that waits or runs long run, so that the battery's own work is not what carries them over?
2. **Bounds.** What bounds a test that spawns a process or invokes a build, so that a slow host yields a verdict about the product rather than the runner's default, and what keeps that true for the next test anybody writes?
3. **Boundaries.** What does the answer fix, and what does it leave to #582 and to TDR-0096's family?

**Root cause versus symptom.** The symptom is a red aggregate on unchanged code. Why red? Elapsed-time assertions and the 5 000 ms default were crossed. Why, with the code unchanged? The host was busy. Why did a busy host decide the verdict? Because these tests measure wall clock for work that waits or runs for seconds, and their bounds (a 5 000 ms default; a 250 ms budget with 15 ms of headroom) were sized on a quiet host. Why was that tolerated? Because the bounds were lifted off the tree, by environment variable, wrapper and preload, one host at a time. Root cause: the bounds that decide verdicts are not the committed ones, and the budget suites run inside the same process as the rest of the battery.

**One correction to the ticket's premise.** The ticket asks that the budget suites not share cores with the rest of the battery. On Bun 1.4.4 no sibling test of the same battery ever ran beside them: `bun test` runs one test file at a time in one process (probe 2). What a budget suite shares with its own battery is the process (the heap, garbage collection and just-in-time state of about sixteen thousand earlier tests, and any child process an earlier test left running) and the host, with every sibling lane's battery. The notes separate the two terms: run standalone, with no battery of its own sharing anything, TC-PARITY-003 still timed out at 110 827 ms under load 16.72. No note measures what the battery itself adds.

**What this decision is not.** It is not a widening of any budget, a shortening of any sleep or a skip. It is not a conversion of these suites to CPU time: TC-DAEMON-121's budget is an elapsed-time property of the product, and a CPU-time assertion would state a different budget. It is not a cross-lane concurrency limit (#582), not a change to `bunfig.toml`, the CI workflows or the product, and not the park-decision clock injection (contract DEC-04), which is the change's determinism fix and stays the contract's.

**Scope of the claim.** The record decides the battery's execution shape for declared budget suites, the per-test timeout rule and its enforcement, what a failed bound reports, and the limits of all three. The list's membership, the check's marker set, the numbers of the pages and the pins are the contract's.

## Constraints (Hard Requirements)

> **Table stakes:** no new dependency, package or tool; TC-SPEND-011 and TDR-0096's rule, the CI workflows, the product, prompts and commands are untouched; no test is skipped; the gate stays inside `pnpm check`. Every alternative below keeps them, so they are not listed per constraint.

### C-1: The default battery runs every suite, the declared ones last

- **Statement:** A full run executes every suite exactly once: a main child that excludes the declared budget suites, then one final serial child that runs exactly those suites. No suite is skipped, duplicated or moved behind an opt-in flag.
- **Source:** AC (ticket GH-615 acceptance criterion 1; contract AC-01, DEC-01, DEC-02) + prior decision (TDR-0081 C-4: no second execution of a test)
- **Verification:** test (the behaviour case through the injected child runner)
- **Negotiable:** no

### C-2: Nothing stated is widened

- **Statement:** No asserted budget, declared timeout or sleep changes: 250 ms, 1 000 ms, 500 ms, 4 000 ms, 10 ms, 60 000 ms and 120 000 ms stay as they are.
- **Source:** AC (ticket GH-615; contract NG-03, AC-04)
- **Verification:** test + code review (the diff touches no asserted number)
- **Negotiable:** no

### C-3: Every test that spawns or builds declares a timeout, and a check proves it

- **Statement:** Every test under `tests/**` (and `packages/*/test/**` when present) that spawns a process or invokes a build declares an explicit positive per-test timeout. A check scans the tree, fails naming each file and test that does not, and fails on a planted timeout-less control.
- **Source:** AC (ticket GH-615 acceptance criterion 2; contract AC-02, API-4)
- **Verification:** test
- **Negotiable:** no

### C-4: A slow host yields a verdict, never the runner's default

- **Statement:** No test that spawns or builds relies on the runner's default, and a failed bound in the daemon latency test names the measured maximum, the budget and the declared timeout while preserving its per-sample record.
- **Source:** AC (contract AC-02, AC-04, API-3) + prior decision (TDR-0096 D-1's second measurement rule: the test bounds its own runtime)
- **Verification:** test + code review
- **Negotiable:** no

### C-5: The battery's report and verdict semantics are preserved

- **Statement:** The pre-check runs once before any child; every test file appears once in the timing report; a non-zero child code is the run's exit code; no duration enters the verdict.
- **Source:** prior decision (TDR-0081 C-4 and D2) + AC (contract AC-01)
- **Verification:** test
- **Negotiable:** no

### C-6: `bunfig.toml` and the product surface are unchanged

- **Statement:** `bunfig.toml` is not edited; no dependency, CLI verb, configuration key, state record, product behaviour, prompt or command definition changes.
- **Source:** AC (contract NG-01, NG-04, NG-05, OQ-02) + internal standard (a `bunfig.toml` touch opens a test-config owner gate with no default, `doc/spec/features/feature-verify-gates.md:653`; VFACT-12)
- **Verification:** `git diff --name-only` + code review
- **Negotiable:** no

## Decision Drivers

**Technical drivers (ranked):**

1. **A red that says what happened.** Among the options that pass the constraints, prefer the one whose red names the product's number, its budget and its timeout, so that a reader tells a regression from a slow host from a hang.
2. **A bound that is readable where it binds.** Prefer a rule whose numbers live in the tree over one that lives in a runner default, an environment variable or a host's wrapper.
3. **Least mechanism.** Prefer flags of the pinned runtime and one check over a harness, a dependency or a reserved runner.

**Operational drivers:**

4. **A rule that holds without being remembered.** A convention in a guide is followed until it is not; prefer a check with a negative control.
5. **Cheap to land beside ten lanes.** Mechanical edits across many files collide with every in-flight lane at sync; prefer the smallest edit set that satisfies the constraints.
6. **Solo-maintainer cost.** One declaration, one rule, one check; a reader can restate the policy in two sentences.

**Business driver:**

7. **A gate that is not answered by rerunning.** Each red in Context was answered by a rerun of the aggregate, which measured 17 to 74 minutes in the notes (17m25s in GH-394; 1 315.80 s in GH-424; 3 956 s in GH-571; 4 438 s in GH-568).

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, on the PM's brief and contract OQ-01's accepted default.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-615 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@pm` (the ticket intake and the brief); `@contract-author` (contract revision 2); `@decision-advisor` (repository analysis, eight probes and this record).
- **Required reviewers:** `@reviewer`; the human owner at the GH-615 pull-request review. No readiness round had run at authoring; the change is `phased`, so its pre-code read and its review read this record. No `@decision-critic` pass is commissioned: this is an R2 record whose load-bearing facts are delivered tests, delivered source, eight changes' own records and executed probes. If the owner or the reviewer treats either precedent as R3, an independent challenge is owed at the pull-request review and is **not claimed here**.
- **Performers:** GH-615 PH-01, PH-02, PH-04, PH-05 and PH-06; `@pm` revises the contract to cite this record and lands the record and its index row through the commit primitive.
- **Informed:** developers and lanes running `pnpm check`; authors of a new test that spawns; the GH-575 family and #582.

**Type and rigor note.** TDR: build and test tooling inside the battery TDR-0081 delivered, with no structure, boundary or record kind added; the caller fixed the type. It is **R2, not R1**: it sets two precedents every lane inherits (the battery's shape, and the first tree-wide test-authorship rule a check enforces), and the ticket's own requirements (no widening, no skipping) are constraints that alternatives must be screened against. It is **not R3**: it reverses by editing one runner file and one check case and by reverting mechanical test edits, it writes no durable byte and adds no dependency, and the mechanism it depends on is measured rather than argued. `blast_radius` is `team`; `reversibility` is `easy`.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The test step spawns one `bun test` child with the two timing flags; `pretest` builds. | FACT | `scripts/gate/battery-durations.ts:29,482,617-629`; `package.json:14,27`; contract VFACT-02 | There would be no section to decide. | High |
| `bunfig.toml`'s `[test]` has no timeout and ignores `tmp/**`, `node_modules/**` and `**/dist/**`. | FACT | `bunfig.toml:1-11`; contract VFACT-01 | A global default would already exist. | High |
| Bun 1.4.4 ignores a `[test] timeout` key and honours the command-line `--timeout`; the per-test default is 5 000 ms. | FACT (executed, probe 1; VFACT-07 independently) | References, probe 1 | A bunfig key would be an eligible alternative. | High |
| `bun test` runs test files one at a time in one process: three 300 ms files took 905 ms with and without `--max-concurrency=1`. | FACT (executed, probe 2; TDR-0096's readiness round found the same at its line 218) | References, probe 2 | The section would restore parallelism, and the ticket's premise would hold as written. | High |
| `--max-concurrency=1` serializes `test.concurrent` tests: three 300 ms concurrent tests took 309 to 311 ms by default and 910 to 911 ms with the flag, against 911 ms for a sequential control and 9 ms for an empty file. | FACT (executed, probe 3) | References, probe 3 | The flag would bind nothing at all. | High |
| `--path-ignore-patterns` replaces `bunfig.toml`'s `pathIgnorePatterns`: a file the bunfig list excluded ran again once the flag was passed, and was excluded again when its pattern was repeated as a flag. | FACT (executed, probe 4) | References, probe 4 | The main child could pass the declared suites alone. | High |
| The flag takes one glob per occurrence: a repeated flag and a brace glob each excluded two files; a comma-joined and a space-separated list excluded none. | FACT (executed, probe 5) | References, probe 5 | Three suites could be excluded in one argument. | High |
| A child runs its named files in sorted order whatever the argument order, with and without `--max-concurrency=1`; a path filter that matches no file exits 1. | FACT (executed, probe 8) | References, probe 8 | The declared order would be the execution order, and a stale declaration would be silent. | High |
| With `--update-timings` a second child's rows merge into the first child's file, and a red child writes its row. | FACT (executed, probe 6; TDR-0081 D2 records the merge) | References, probe 6 | The report would need a merge step of its own. | High |
| Nine `*.test.ts` files sit under `node_modules/` in this checkout; none under `**/dist/**`, and under `tmp/` only this author's probe files while they existed. | FACT (`find`, 2026-12-20) | this author's search | Dropping the bunfig list would rescan nothing today. | High today |
| TC-DAEMON-121 declares no timeout, asserts 250 ms and 1 000 ms over five samples on the real clock, and measured 232.64 to 234.86 ms and 232.66 to 234.99 ms at load about 6. | FACT (the suite read and executed, probe 7; VFACT-05) | `tests/behaviour/daemon-foreground-stop-latency.test.ts:83-132` | The margin statement of D-4 would not hold. | High |
| TC-PROJ-037 and TC-PARITY-003 declare 120 000 ms and 60 000 ms in two syntactic forms; none of the three suites names a spawn API. | FACT | `tests/behaviour/projects-performance.test.ts:93-94,104,147,202,230`; `tests/conformance/dispatch/dispatch-parity-battery.test.ts:142-146,285`; a search over the three files | The suites would be TDR-0096's family's to convert if they spawned, and the scan would be simpler if one form existed. | High |
| TC-PARITY-003's suite ran in 6.12 s alone at a load average of 5.3, against 80 445 ms in an aggregate and 110 827 ms standalone at load 16.72 in GH-568, and about 141 s in GH-438. | FACT (6.12 s executed by this author, probe 7; the other figures are the notes' and were not re-run) | `chg-GH-568-pm-notes.yaml:88`; `chg-GH-438-pm-notes.yaml:136` | The host would not be the dominant term. | High for the figures |
| Eight changes' gate notes record the reds and the accommodations quoted in Context. | FACT (the notes; not re-run) | `chg-GH-346-pm-notes.yaml:416-419,432-434`; `chg-GH-350-pm-notes.yaml:727-730`; `chg-GH-394-pm-notes.yaml:826-829,842-846`; `chg-GH-424-pm-notes.yaml:372-375`; `chg-GH-532-pm-notes.yaml:70,73`; `chg-GH-568-pm-notes.yaml:88`; `chg-GH-571-pm-notes.yaml:70,79,82`; `chg-GH-438-pm-notes.yaml:136` | The defect would be rarer or smaller than stated. | High |
| Lexically, 1 984 test files; 137 name a spawn API; 87 declare a timeout in either form; 104 spawn-naming files declare none; 26 support files under `tests/` name a spawn API; no check asks. | FACT (lexical search, 2026-12-20: a bound on the check's count in either direction) | this author's search; VFACT-06 | C-3 would be satisfied already, or far larger than estimated. | Medium |
| An elapsed-time assertion sits outside the declared list: state-fence-wait asserts elapsed time at most 400 + 60 ms and 8 000 + 60 ms, and went red at 10 712 ms in GH-532. | FACT | `tests/behaviour/state-fence-wait.test.ts:353,376`; `chg-GH-532-pm-notes.yaml:70` | The declared list would be complete over the tree's elapsed assertions. | High |
| TDR-0096 scopes its rule to pure folds, leaves work that waits or spawns to a new decision and converts neither TC-PROJ-037 nor TC-PARITY-003. | FACT | `doc/decisions/TDR-0096-load-robust-performance-gates.md:355,377,423`; contract VFACT-13 | This record would amend TDR-0096 instead of sitting beside it. | High |
| TDR-0081 C-4 adds no second test execution and lets no duration fail `pnpm check`; D2 reads durations from one battery run out of one timing file truncated before the run. | FACT | `doc/decisions/TDR-0081-gate-battery-duration-and-affected-selection.md:107-112,253-261` | A two-child battery would contradict a standing rule. | High |
| The ticket's text, its ten sibling lanes at load about 16 and its 22-record window are as the PM's intake relays them. | ASSUMPTION (this author did not read the ticket) | `chg-GH-615-pm-notes.yaml:19`; contract VFACT-11 | The documented load would rest on a second-hand reading. | Medium |
| #582 limits concurrent batteries to at most two per host, and the GH-575 family decides the other timing budgets. | ASSUMPTION (named by contract NG-02 and OQ-03 and by TDR-0096 D-4; neither has a folder or a commit in this checkout on 2026-12-20) | the contract; `chg-GH-615-pm-notes.yaml:19` | D-4's residual would be assigned to a change that does not exist. | Medium |
| A 30 000 ms declaration covers the slow-down a process-spawning test suffers on the shared host. | ASSUMPTION (a judgement at six times the default; no run has recorded the ratio) | contract DEC-03 | A test would still time out at its declared value on a loaded host. | Low |
| How many tests PH-02's scan flags, and how many spawn only through one of the 26 support files. | TO-CONFIRM | contract PROOF-02 | The edit set's size and the scan's reach are unknown until the base-red run. | - |
| What the declared suites measure under sibling-lane load once the section exists. | TO-CONFIRM (no run exists; the code does not exist) | contract PROOF-01 `notProven` | D-4's first claim is argued, not demonstrated, until a loaded run is recorded. | - |
| Why TC-PARITY-003 takes 6 s here and 110 to 141 s there. | TO-CONFIRM | the TC-PARITY-003 row above | The host term is a range, not a ratio. | - |
| Whether Bun keeps these flag semantics on the next pinned version. | TO-CONFIRM | `.bun-version` (1.4.4) | D-1's mechanics would need re-probing; PH-01's pins would fail loudly. | - |

The facts that carry this decision are read in one runner, one bunfig file, three suites, two records and eight changes' notes, and eight probes this author ran on the pinned runtime. The ticket, #582 and the GH-575 family are disclosed as assumptions because this checkout cannot show them. What no one has yet measured (the scan's count, the loaded-host verdict, the slow-down ratio) is `TO-CONFIRM` with an owner below, not waived.

## Mental Models & Techniques Used

- **First principles.** What is a per-test timeout for? To end a hang. A bound meant to catch a hang has no business sitting near the honest duration, and no business living anywhere but beside the test it bounds. The runner's 5 000 ms is a hang guard sized for a unit test, applied to tests that start processes.
- **5 Whys.** The aggregate is red. Why? Elapsed assertions and the default were crossed. Why, unchanged code? The host was busy. Why did the host decide? The verdicts are wall clock and the bounds were quiet-host sized. Why was that tolerated? The bounds were lifted off the tree. Root cause: the bounds that decide are not the committed ones.
- **Inversion.** What makes a battery red on unchanged code? A bound tight to the honest duration; a bound that lives off the tree; a bound that applies on one invocation path only (the battery) and not on another (a direct run, preflight's confined command); a rule nobody checks.
- **Second-order thinking.** A timeout lift teaches the next lane to lift the timeout. A declared floor makes a hang cost more. Mechanical edits across a hundred files collide with every lane in flight. A lexical check can flag a file that cannot spawn and miss one that spawns through a helper.
- **Systems thinking.** The battery is one of several batteries on one host. The section closes the battery's own contribution; the host's belongs to #582; each budget's margin belongs to TDR-0096's family.
- **Opportunity cost.** A reserved quiet runner costs a runner and a second battery place and still leaves the lane's own battery exposed. Two flags of the pinned runtime cost one process start.
- **KISS.** One declaration, two children, one rule, one check, one failure message shape.
- **Reversibility.** One runner file returns to one child; deleting the check case and the declarations returns the default. Nothing durable changes either way.

## Alternatives Considered

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails. Every constraint is `negotiable: no`, so no driver score rescues a failing option.

| | C-1 every suite once, declared last | C-2 nothing widened | C-3 declared and checked | C-4 verdict, not default | C-5 report and verdict kept | C-6 bunfig, surface unchanged |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 one child, the default, host accommodations | ❌ | ✅ | ❌ | ❌ | ✅ | ✅ |
| ALT-1a one runner-level `--timeout` | ❌ | ✅ | ❌ | ✅ in the battery only | ✅ | ✅ |
| ALT-1b a `[test] timeout` in bunfig | ❌ | ✅ | ❌ | ❌ ignored on 1.4.4 | ✅ | ❌ |
| ALT-2 convert the suites to TDR-0096's rule | ✅ | ❌ | ❌ | ❌ | ✅ | ✅ |
| ALT-3 out of the per-change battery | ❌ | ✅ | ❌ | ✅ there | ❌ | ✅ |
| ALT-4 skip under load, or retry until green | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ |
| ALT-5 selected: the serial section, declared timeouts and a check | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

### Alternative 0 — Do Nothing: One Child, the Default, Host Accommodations

- **Eligibility:** Not eligible (fails C-1, C-3 and C-4).
- **Summary:** The battery keeps one child; a test without a declaration keeps the 5 000 ms default; a shared host is answered by reruns and off-tree timeout lifts.
- **Constraint compliance:** Passes C-2, C-5 and C-6. Fails C-1: there is no serial section. Fails C-3: 104 spawn-naming files declare no timeout and nothing asks. Fails C-4: twelve failures at the default at load about 32, and the daemon latency test carries neither a timeout nor a message.
- **Driver fit:** Serves 3 and 5; fails 1, 2, 4, 6 and 7.
- **Pros:** No file changes.
- **Cons:** The bounds that decide verdicts stay the host's, and every red costs a battery.
- **Why rejected:** It is the defect.

### Alternative 1 — One Global Default, Raised

- **ALT-1a, one `--timeout=<n>` on the battery's child arguments.** *Not eligible (fails C-1 and C-3).* The flag is honoured on Bun 1.4.4 (probe 1) and one line would lift every undeclared test. It fails the ticket's requirement that each test declare its own bound, and it protects one invocation path only: a direct `bun test <file>`, the contract's own verify commands and preflight's confined environment, which drops `BUN_OPTIONS` (GH-571), all stay at 5 000 ms. The bound is invisible where the test is written, and the hang cost of all sixteen thousand tests rises to spare the few that spawn.
- **ALT-1b, a `[test] timeout` key in `bunfig.toml`.** *Not eligible (fails C-3, C-4 and C-6).* The key is ignored on the pinned runtime (probe 1; VFACT-07), and the edit opens a no-default owner gate (VFACT-12). Where a later Bun honours it, it is ALT-1a by another file.
- **Driver fit:** Best on 3 and 5; fails 1, 2 and 4.
- **Pros:** One line; no mechanical edits; no conflict surface for in-flight lanes.
- **Cons:** It is the off-tree accommodation made permanent, and it holds only where the wrapper runs.
- **Why rejected:** The ticket asks for a bound per test, and a red that names a bound the test cannot show answers nothing.

### Alternative 2 — Convert the Three Suites to TDR-0096's CPU-Time Rule

- **Eligibility:** Not eligible (fails C-2, C-3 and C-4).
- **Summary:** Assert each budget on process CPU time and an examination count, as TC-SPEND-011 does.
- **Constraint compliance:** Passes C-1, C-5 and C-6. Fails C-2: TC-DAEMON-121's budget is the time a signalled daemon takes to stop, which is elapsed time by definition; a CPU-time assertion states a different budget under the same number. TDR-0096 scoped its rule to pure folds for this reason and left these suites to a family change (its D-2.6 and D-4). It also fails C-3 and C-4: it is silent about the tests that spawn, which is the other half of the defect.
- **Driver fit:** Serves 1 for the two in-process suites; fails 6 and 7.
- **Pros:** The one method in this repository whose verdict is closed to the host.
- **Cons:** It changes what the waiting suite asserts, and it does nothing for the default-timeout failures.
- **Why rejected:** It converts budgets, which this change forbids, and leaves the larger class of reds untouched.

### Alternative 3 — Take the Budget Suites out of the Per-Change Battery

- **Eligibility:** Not eligible (fails C-1 and C-5).
- **Summary:** Run the three suites in a scheduled job on a quiet runner, or behind an opt-in flag the default battery does not pass.
- **Constraint compliance:** A quiet runner satisfies C-2 to C-4 there. Both forms fail C-1: the default battery no longer runs every suite, which the ticket forbids. The battery's report loses their rows and its exit code no longer carries their verdict, which fails C-5.
- **Driver fit:** Serves 1 and 6; fails 5 and 7.
- **Pros:** The per-change battery loses its load-sensitive suites.
- **Cons:** A latency regression in the daemon lands and is found by a job nobody blocks on.
- **Why rejected:** It trades a gate for a report, and the default `pnpm test` would silently skip them.

### Alternative 4 — Skip under Load, or Retry until Green

- **Eligibility:** Not eligible (fails C-1, C-2, C-3 and C-4).
- **Summary:** Skip a budget suite when the host load is high, or rerun a failed test until it passes.
- **Constraint compliance:** Fails C-1 (a skipped or rerun suite is not run once), C-2 (a best-of-n is a weaker assertion under the same number), C-3 and C-4 (the red stops saying what happened).
- **Driver fit:** Serves 5 only.
- **Pros:** The aggregate turns green.
- **Cons:** A regression and a busy host become indistinguishable. GH-394 wrote the rule this repository already keeps: a knowingly-passing-on-retry gate is recorded with its observation trail, never silently.
- **Why rejected:** The ticket forbids skipping, and it hides exactly the signal the gate exists to give.

### Alternative 5 — Selected: The Serial Section, Declared Timeouts and a Check

- **Eligibility:** Eligible (passes C-1 to C-6).
- **Summary:** One ordered declaration in the runner drives a main child's exclusion and one final serial child. Every test that spawns a process or invokes a build declares its own timeout, and a check with a planted control fails any that does not. A failed bound names its three numbers. `bunfig.toml` is unchanged.
- **Constraint compliance:** C-1 by two children over disjoint file sets and a declaration that fails the child when it names a missing file (probe 8). C-2 by touching no asserted number. C-3 by declarations in the tree and a check that proves its own non-vacuity. C-4 by a declared timeout and a message naming the measured value, the budget and the timeout. C-5 by one pre-check, a timing file the second child merges into (probe 6) and the first non-zero child code. C-6 by leaving `bunfig.toml`, the product and the workflows untouched.
- **Driver fit:** Best on 1, 2, 4 and 7; good on 3 and 6; weakest on 5.
- **Pros:** The bounds that decide are the committed ones, on every invocation path, and a red says which of three things happened.
- **Cons:** The declared suites' verdicts stay the host's; the mechanical edits are wide; the main child's exclusion carries a coupling to `bunfig.toml`.
- **Why chosen:** It is the only alternative that keeps every suite in the default battery, bounds every spawning test in the tree and widens nothing.

## Decision

- **Decision:** Alternative 5, in D-1 to D-4. The execution shape is D-1, the timeout rule is D-2, what a failed bound reports is D-3, and the limits of all three are D-4.
- **Rationale (tied to drivers):** A failed bound names its three numbers (driver 1). Every bound that decides a verdict lives in the tree (driver 2). It uses four facilities of the pinned runtime (two flags, the per-test timeout option and the timing file) and one check case (driver 3). The rule holds without being remembered because a planted control fails the check when it stops seeing (driver 4). It is one declaration and one rule a reader can restate (driver 6), and the reds of Context stop costing batteries (driver 7). It is weakest on driver 5, and D-4 says so.
- **Decider:** The human owner, at the GH-615 pull-request review. This record is `Proposed` and grants no authority until then.
- **Conditions for revisit:** The `revisit_triggers` of the front matter; the first is a declared suite red on unchanged code inside the section at an admissible load.

### D-1: The serial section — one declaration, two children (contract DEC-01, DEC-02)

The runner declares one ordered list of wall-clock budget suites (today `tests/behaviour/daemon-foreground-stop-latency.test.ts`, `tests/behaviour/projects-performance.test.ts` and `tests/conformance/dispatch/dispatch-parity-battery.test.ts`). A full run is two children over disjoint file sets: the main `bun test` child with the timing flags and an exclusion for the declared paths, then one final child `bun test --max-concurrency=1 <declared paths>`. The pre-check runs once before either child, the first non-zero child code is the run's exit code, the timing report carries every file once, `run-affected` routes a selected declared suite to the same final child, and the declared order is printed or exported.

**What D-1 requires of its implementation, measured on the pinned runtime.** The contract's single-file probe (VFACT-07) did not reach four behaviours of Bun 1.4.4:

1. **The exclusion flag replaces, it does not extend.** `--path-ignore-patterns` discards `bunfig.toml`'s `pathIgnorePatterns` (probe 4). A main child that passes only the declared suites rediscovers `tmp/**`, `node_modules/**` and `**/dist/**`, which hold nine dependency test files today. The main child carries the three bunfig patterns beside the declared suites; that restatement is a coupling to `bunfig.toml`, and PH-01 pins it.
2. **One glob per occurrence.** A repeated flag or a brace glob excludes several files; a comma-joined or space-separated list excludes none (probe 5).
3. **The order is declared, not executed.** The final child runs its named files in sorted order whatever the argument order (probe 8). "Declared order" is the order of the declaration and of the arguments the behaviour test observes; no page may claim an execution order Bun does not give. A declared path that matches no file exits 1, so a stale declaration is red, not silently narrower.
4. **The report needs no merge step.** A second child's rows merge into the first child's file when nothing truncates it between the children (probe 6); the runner truncates once, before the first child, as TDR-0081 D2 already requires.

### D-2: The per-test timeout rule — declared where it binds, checked with a control (contract DEC-03)

1. **Scope.** Every test under `tests/**` and, when the directory exists, `packages/*/test/**` that spawns a process or invokes a build declares an explicit positive per-test timeout through Bun's per-test option or third argument. A test that neither spawns nor builds is untouched and keeps the runner's default.
2. **Values.** A declared value is its author's statement and is preserved (60 000 ms and 120 000 ms in the three suites). A new declaration is at least 30 000 ms. **The floor is a judgement, six times the default, not a measured ratio.** The one slow-down this record can compute is larger: the parity suite at 6.12 s here and 110 827 ms standalone under load 16.72, about eighteen times. A 30 000 ms declaration therefore moves the boundary where a slow host becomes a timeout; for a test whose quiet duration exceeds about 1.7 s on such a host it does not remove it.
3. **Enforcement.** One check case scans the tree for the spawn and build markers (the `node:child_process` spawn and exec APIs, `Bun.spawn`, `Bun.$` and build invocations), requires a declaration on every test that contains or reaches one, fails naming each file and test, and fails on a planted timeout-less control. **The scan is lexical.** It proves a declaration, never that the declared value is enough (contract PROOF-02's `notProven`); it sees a spawn reached through one of the 26 support files under `tests/` only as far as its rules follow imports; and it must accept both forms the tree already uses, the `{ timeout: n }` option and the positional third argument, or it flags 71 files that already declare.
4. **Why per test, in the tree.** A bound that decides a verdict must be readable where the test is written, must hold on every invocation path (the battery, a direct run, preflight's confined command, CI), and must not depend on a host's environment. Every accommodation in Context failed one of these: an environment variable, a PATH wrapper and a preload, one of which another guard strips from the child suites it spawns.

### D-3: What a failed bound reports (contract DEC-05)

The daemon latency test keeps its budgets and its five-sample shape, declares 60 000 ms, and on failure names the measured maximum, the budget and the declared timeout while printing each sample. The rule generalizes to every test whose verdict is an elapsed-time bound: a red then says which of three things happened. The product exceeded its budget (measured above budget inside the serial section on a host at the load the pages admit). The host slowed the work (measured above budget with sibling batteries running). Or the test hung (the timeout ended it).

### D-4: The bounds — what this decision establishes and what it does not

1. **It removes the battery's own load, and that is a smaller thing than the ticket's wording suggests.** After the main child exits, the declared suites run in a fresh process in which no test of the same battery is running, because Bun 1.4.4 already ran them one at a time. What the fresh process buys (no heap, garbage-collection or just-in-time state carried from about sixteen thousand earlier tests, and no child process of the main child still awaited) is argued here, not measured; what the runtime's own loader and collector threads add is not measured either. The split costs one process start and no parallelism.
2. **It does not close the verdict to the host.** These suites assert elapsed time or wait on a real clock, and a sibling lane's battery still moves the measured value. TC-DAEMON-121 has about 15 ms of headroom and went red four times between 250.27 and 256.95 ms on unchanged code; TC-PARITY-003 timed out standalone at 110 827 ms under load 16.72 against its preserved 60 000 ms. On such a host the section does not turn them green. That term belongs to #582 and, budget by budget, to TDR-0096's family.
3. **It converts one class of reds from timeouts into verdicts.** A test that spawns and takes 5 to 30 s on a loaded host reports its assertion instead of the runner's default. A test that needs longer than its declared value still times out, by C-2.
4. **A declared timeout is a hang guard, not a budget.** It never passes a test that fails its assertion, because the assertion decides first. Raising it cannot mask an asserted regression; it can only let a hang run longer. A hung process-spawning test now costs up to its declared value (30 000 to 120 000 ms) instead of 5 000 ms.
5. **The boundaries.** TC-SPEND-011 and TDR-0096's rule are untouched; no budget is widened; `bunfig.toml`, the CI workflows, prompts, commands and the product are unchanged. The park-clock injection (contract DEC-04) is the change's determinism fix and not this record's object, although it answers the same kind of defect: a verdict that read the host instead of the product. #582 and the GH-575 family stay out of scope.
6. **TDR-0081 is not amended.** Its C-4 holds: each test executes once and no duration enters the verdict. Its renderer's input contract holds: one timing file in Bun's shape, truncated before the battery. The battery now reaches that file through two children, and PH-01 pins that each file appears once.

**Reversal.** Editing one runner file returns one child. Deleting the check case and the mechanical declarations returns the default. The pages return with PH-05's commit. Nothing durable changes in either direction.

### Constraint Compliance Attestation

The chosen alternative (ALT-5) satisfies every constraint C-1 to C-6. No accepted-risk exception is taken and no constraint is knowingly violated.

| Constraint | Attestation |
|---|---|
| C-1 | Two children over disjoint file sets; the declared suites run only in the final child; a declaration that names a missing file fails that child with exit 1 (probe 8). |
| C-2 | No asserted number, declared timeout or sleep is edited; the diff is read for it at review. |
| C-3 | Declarations in the tree and a check that fails on a planted timeout-less control; the scan's count and reach are PH-02's base-red run (Unresolved Questions). |
| C-4 | The daemon latency test declares 60 000 ms and names the measured maximum, the budget and the timeout; no spawning test keeps the default once the check is green. |
| C-5 | One pre-check before either child; the timing file is truncated once and the second child merges into it (probe 6); the first non-zero child code is the run's code; no duration is asserted. |
| C-6 | `bunfig.toml`, the product, the workflows, prompts and commands are not edited; the main child restates the bunfig patterns in its arguments instead. |

## Trade-offs & Consequences

### Positive Outcomes

- A test that spawns is bounded by a number in the tree, visible to its reader and the same on every invocation path.
- The declared budget suites run in a fresh process after the battery's own work is over, at the cost of one process start.
- A failed bound names the measured value, the budget and the timeout, so a red distinguishes a regression, a slow host and a hang.
- The rule holds for the next author: a new test that spawns and declares nothing fails a check by name.
- No budget is widened, no test is skipped, `bunfig.toml` is untouched and no dependency is added.
- The precedent is written with its limits: the next reader knows the section removes the battery's load and not the host's.

### Negative Outcomes

- **The declared suites' verdicts stay the host's.** TC-DAEMON-121 has about 6 per cent of headroom and TC-PARITY-003 a 60 000 ms guard that a loaded host exceeds by nearly two times, section or not.
- **The mechanical edits are wide.** 104 spawn-naming files declare no timeout today; each edit is a conflict surface for every lane in flight at sync.
- **A hang costs more.** A hung process-spawning test now runs up to its declared value.
- **The main child's exclusion carries a coupling.** Because the flag replaces the bunfig list, the runner restates three `bunfig.toml` patterns; a bunfig edit must be mirrored or the main child's discovery changes silently unless PH-01 pins it.
- **The declared order is not the execution order.** A reader may credit `--max-concurrency=1` and the argument order with more than Bun 1.4.4 gives: files already ran one at a time, and in sorted order.
- **The declared list is hand-maintained.** No scan finds elapsed-time assertions; state-fence-wait asserts 8 000 + 60 ms, went red in GH-532 and is not in the list, so it stays in the main child.
- **The check is lexical.** It can flag a file that names a spawn API it cannot reach in a timed test and miss a test that spawns through a helper; both directions are unmeasured until PH-02's base-red run.
- **The 30 000 ms floor is a judgement.** On a host that slows work eighteenfold it still ends a test whose quiet duration exceeds about 1.7 s.
- **A test that waits without spawning keeps the default.** The rule's scope is the ticket's (spawn or build), not slowness.
- **The battery has more states.** A green first child and a red second, rows lost if a child truncates the timing file, and TDR-0081's "one battery run" now means two processes.

### Unresolved Questions

- [ ] The exclusion flag replaces the bunfig list: does PH-01 restate the three patterns in the runner, is the coupling pinned, and does the contract record the fact? (owner: @pm and GH-615 PH-01; this record's probe 4)
- [ ] The final child executes in sorted order: do the pages state a declared order only, and is the AC-01 wording "in declared order" read as the declaration's and the arguments'? (owner: GH-615 PH-01 and PH-05)
- [ ] Is the declared list complete over the tree's elapsed-time assertions, and is a pin owed for "a new elapsed-time assertion joins the declaration"? (owner: GH-615 PH-01; recommended default: declare the ticket's three and pin the join rule)
- [ ] How many tests does the scan flag, how many through helpers, and does it accept both declaration forms? (owner: GH-615 PH-02's base-red run)
- [ ] What do the declared suites measure under sibling-lane load once the section exists, and at what load? (owner: the first loaded-host battery after merge, recorded in pm-notes)
- [ ] Is TC-PARITY-003's 60 000 ms a hang guard sized for a quiet host, to be re-decided on its merits? (owner: the GH-575 family, citing TDR-0096 and this record)
- [ ] Is TC-DAEMON-121's 250 ms cancellation budget a product latency budget to keep, or a load-marginal bound to re-decide? (owner: the owner; GH-394 named it a follow-up candidate)
- [ ] Does #582 bound cross-lane battery concurrency, without which this section's verdicts stay the host's? (owner: #582)
- [ ] What slow-down ratio does a loaded host impose on a process-spawning test, and is 30 000 ms the right floor once it is recorded? (owner: the first retrospective of this record)
- [ ] Should a decision-record test pin this record and its index row? (owner: the GH-615 pull-request review; recommended default: no pin unless the contract declares the test path)

## Implementation Plan

This record is GH-615's companion decision, and its implementation is that change's own delivery (contract revision 2, PH-01 to PH-06). The record is landed before the code it governs.

1. **This step: the record and its index row.** This record at the next free TDR id, with one row and one paragraph in `00-index.md`. An untracked file is staged by the commit primitive only inside a declared scope, so the contract declares this record's path before the commit that lands it. **Exit:** the record and its row are on the branch.
2. **The contract revision.** DEC-01, DEC-02, DEC-03 and DEC-05 cite this record, OQ-01 closes, and D-1's four measured mechanics enter as facts. **Exit:** readiness and review find the decisions cited and the mechanics recorded.
3. **The serial section (PH-01).** The declaration, the two children, the bunfig patterns restated, the merged report and the pins, including one that fails if the main child rediscovers `node_modules/**` or `tmp/**`. **Exit:** the behaviour case is green and a real battery lists every file once.
4. **The timeout rule (PH-02).** The check with its planted control, then the remediation of what its base-red run names. **Exit:** zero findings and the control red by name, with no asserted number changed.
5. **The diagnostics and the pages (PH-04, PH-05, PH-06).** The daemon test's timeout and messages; the four pages stating a two-child battery, a declared order and the timeout rule; the pins and the changeset. **Exit:** the aggregate gate exits 0.

**Rollout guardrails.** The record precedes the code. No asserted number, sleep or declared timeout is edited. `bunfig.toml`, the workflows and the product are untouched. The serial section's claim is stated as the pages can defend it: the battery's own load removed, the host's not.

## Communication Plan

Audiences: developers and lanes running `pnpm check`, authors of a new test that spawns a process or invokes a build, and the GH-575 family and #582 (`governance.informed`). Message: the battery runs its declared wall-clock budget suites in one final serial child; a test that spawns declares its own timeout or fails a check by name; a failed bound names the measured value, the budget and the timeout; and the declared suites' verdicts stay the host's until #582 and each budget's own decision. Channel: the GH-615 pull request, the four reconciled pages and this record. Timing: at rollout; a new test reads the check's message the first time it forgets.

## Verification Criteria

- **Metric: every spawning test declares a timeout.** Measurement point: the check case. Method: the tree scan and the planted control. Target: zero live findings and the control red by name. Window: PH-02. Owner: GH-615.
- **Metric: the section's shape.** Measurement point: the behaviour case through the injected child runner. Method: recorded child invocations. Target: the main child excludes the declared paths and keeps the bunfig patterns; one final child runs exactly the declared paths with `--max-concurrency=1`; the pre-check runs once; the first non-zero code is the run's. Window: PH-01. Owner: GH-615.
- **Metric: the report is whole.** Measurement point: a real battery's timing table. Method: reading the rows. Target: every test file exactly once and no row from `node_modules/**` or `tmp/**`. Window: PH-06's aggregate run. Owner: `@runner`.
- **Metric: nothing stated is widened.** Measurement point: the branch's diff. Method: `git diff` over the suites. Target: no change to 250, 1 000, 500, 4 000, 10, 60 000 or 120 000, and no skip. Window: the pull-request review. Owner: `@reviewer`.
- **Metric: the split costs no parallelism.** Measurement point: the aggregate's test step on a quiet host. Method: its wall time against the pre-change run at a recorded load. Target: within one process start and run-to-run variance. Window: PH-06. Owner: GH-615.
- **Metric: what the section does under load, stated rather than promised.** Measurement point: one battery with sibling batteries running. Method: a recorded load average and the three suites' printed values. Target: a red, if there is one, names the measured value, the budget and the timeout. Window: the first loaded-host battery after merge. Owner: `@pm`.
- **Metric: the floor's basis.** Measurement point: the same run. Method: the ratio of each declared suite's loaded duration to its quiet one. Target: a recorded ratio that confirms or re-decides 30 000 ms. Window: the first retrospective. Owner: the owner.

## Confidence Rating

**Medium-high.** The defect is established by eight changes' own records: elapsed-time verdicts and the runner's default crossed on unchanged code, and answered off the tree. The mechanics are established by execution on the pinned runtime: the bunfig key ignored and the command-line flag honoured, files run one at a time, the ignore flag replacing the bunfig list one glob at a time, sorted execution order, the timing file merging across children, and the daemon test's 15 ms of headroom. What is argued and not demonstrated is the remedy's reach: the serial section's gain rests on Bun's sequential execution and on what a fresh process is reasoned to buy, with no before-and-after loaded run; the cross-lane term is out of reach by design; and the scan's count, the slow-down ratio and the 30 000 ms floor are unmeasured. AI-generated confidence is not evidence; the probes and the notes are.

## References

- [GH-615 contract](../changes/2026-12/2026-12-19--GH-615--gate-battery-wall-clock-budgets/chg-GH-615-contract.yaml) at revision 2: DEC-01 to DEC-06, OQ-01 to OQ-03, AC-01 to AC-06, NG-01 to NG-05, VFACT-01 to VFACT-13, PROOF-01 to PROOF-06, PH-01 to PH-06.
- [GH-615 pm-notes](../changes/2026-12/2026-12-19--GH-615--gate-battery-wall-clock-budgets/chg-GH-615-pm-notes.yaml): the intake of 2026-12-19 (`:19`) and the contract note that accepts OQ-01's default (`:22`).
- The eight gate runs whose notes carry the trigger: [GH-346](../changes/2026-11/2026-11-18--GH-346--installable-versioned-binary/chg-GH-346-pm-notes.yaml) `:416-419,432-434`; [GH-350](../changes/2026-11/2026-11-19--GH-350--provider-policy/chg-GH-350-pm-notes.yaml) `:727-730`; [GH-394](../changes/2026-11/2026-11-23--GH-394--credential-owner-strategies/chg-GH-394-pm-notes.yaml) `:826-829,842-846,854-855`; [GH-424](../changes/2026-11/2026-11-30--GH-424--gate-battery-durations/chg-GH-424-pm-notes.yaml) `:372-375`; [GH-438](../changes/2026-12/2026-12-15--GH-438--verification-evidence/chg-GH-438-pm-notes.yaml) `:136`; [GH-532](../changes/2026-12/2026-12-15--GH-532--lifecycle-aware-soft-context-compaction/chg-GH-532-pm-notes.yaml) `:70,73`; [GH-568](../changes/2026-12/2026-12-16--GH-568--held-landing-budget-and-ci-waiver/chg-GH-568-pm-notes.yaml) `:88`; [GH-571](../changes/2026-12/2026-12-16--GH-571--fresh-lane-provisioning-build-bound/chg-GH-571-pm-notes.yaml) `:70,79,82`.
- `scripts/gate/battery-durations.ts:29,482,617-629`, `bunfig.toml:1-11` and `package.json:14,27`: the delivered runner, the delivered bunfig file and the test step.
- The three suites and the one outside the list: `tests/behaviour/daemon-foreground-stop-latency.test.ts:2-9,83-132`; `tests/behaviour/projects-performance.test.ts:54,93-94,104,147,202,230`; `tests/conformance/dispatch/dispatch-parity-battery.test.ts:142-146,285`; `tests/behaviour/state-fence-wait.test.ts:353,376`.
- [feature-quality-gates-and-pr.md](../spec/features/feature-quality-gates-and-pr.md) `:68,184`, [testing-strategy.md](../../.ai/rules/testing-strategy.md) `:58-63` and [feature-verify-gates.md](../spec/features/feature-verify-gates.md) `:653`: the single-child statements and the test-config owner gate.
- [TDR-0081](TDR-0081-gate-battery-duration-and-affected-selection.md): the battery, C-4's no-second-execution rule and D2's one timing file.
- [TDR-0096](TDR-0096-load-robust-performance-gates.md): the pure-fold rule, its scope limit (D-2.6) and the family it leaves unconverted (D-4).
- This author's probes (2026-12-20, Bun 1.4.4, 16 CPUs, one-minute load average 5.3 to 6.0, run in the worktree's ignored `tmp/tmpdir` and removed after; no tracked file written). *Probe 1:* with `[test] timeout = 100` a 300 ms test passed, and `--timeout=100` ended it at 100 ms. *Probe 2:* three files each sleeping 300 ms ran in 905 ms with and without `--max-concurrency=1`. *Probe 3:* three `test.concurrent` 300 ms tests in one file ran in 309 to 311 ms by default and 910 to 911 ms with the flag; a control of three sequential 300 ms tests took 911 ms and an empty file 9 ms. *Probe 4:* with `pathIgnorePatterns = ["cfgign/**"]` in bunfig, `--path-ignore-patterns='**/b.test.ts'` excluded `b` and ran the bunfig-excluded `c`; adding `--path-ignore-patterns='cfgign/**'` excluded `c` again. *Probe 5:* a repeated flag and `**/{b,d}.test.ts` each excluded two files; `'**/b.test.ts,**/d.test.ts'` and a space-separated list excluded none. *Probe 6:* two children with `--timings=t.json --update-timings` over disjoint files left both rows in one file, and a red child added its row. *Probe 7:* the delivered TC-DAEMON-121 (cancellation 232.64 to 234.86 ms, stop 232.66 to 234.99 ms) and the parity suite (11 pass, 6.12 s). *Probe 8:* `bun test z.test.ts x.test.ts y.test.ts` ran `x`, `y`, `z`, with and without the flag; a filter naming no file exited 1.
