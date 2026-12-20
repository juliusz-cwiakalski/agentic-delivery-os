---
id: TDR-0097
decision_type: tdr
status: Proposed
created: 2026-12-20
decision_date: null
last_updated: 2026-12-20
summary: "GH-615: the repository gate battery runs its declared wall-clock budget suites in one final serial child after a main child excludes them, and every test under the test tree that spawns a process or invokes a build declares its own explicit per-test timeout, directly or through a relative import under the test tree or into the dev-only test harness and the binary build entry, enforced by a tree-scanning check that follows those imports, stops at those three roots and fails on four planted negative controls; a test that reaches a spawn only through product code or another script is outside the check and is not claimed; bunfig.toml is unchanged. The declared list holds daemon-foreground-stop-latency, projects-performance and dispatch-parity-battery; the runner verifies each declared path exists itself, because Bun 1.4.4 treats a missing named path as a filter when another file matches; every declared value is preserved, a new declaration is at least 30 000 ms, and the five files that already declare below it are a fixed baseline the check holds as its own data, never read from the tree it scans. A failed bound in either elapsed-time suite names its measured value, its budget and its declared timeout. The section removes the battery's own contribution to a wall-clock verdict and does not close the verdict to the host: these suites wait on a real clock or run long in-process, which TDR-0096 bounds to pure folds, so their verdicts stay sensitive to sibling lanes (#582) and to each budget's own margin. Measured on Bun 1.4.4: bun test already runs files one at a time, so the section's isolation is a fresh process after the main child exits and --max-concurrency=1 binds only concurrent tests; a [test] timeout key in bunfig is ignored while the CLI --timeout is honoured; --path-ignore-patterns replaces bunfig's pathIgnorePatterns and takes one glob per occurrence, so the main child must carry the three bunfig patterns beside the declared suites; a child runs its named files in sorted order, so the declared order is an order of declaration, not of execution; and a named path that matches no file exits 0 when another named file matches, so the runner cannot lean on the child's exit code. No budget is widened, no test is skipped, and no record is amended or superseded. It is Proposed and the owner accepts it at the GH-615 pull-request review."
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
  driver: "@decision-advisor (the PM's brief and contract OQ-01's accepted default route the serial wall-clock section and the per-test timeout policy here, and OQ-01 is answered by this record; this record)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-615 pull-request review; AI does not accept this R2 record and grants no authority until then"
  contributors:
    - "@pm (the GH-615 ticket intake and the brief that fixes the decision and its boundaries)"
    - "@contract-author (contract revisions 2 to 49: DEC-01 to DEC-06, OQ-01 to OQ-03, AC-01 to AC-06, VFACT-01 to VFACT-15, PROOF-01 to PROOF-08)"
    - "@decision-advisor (repository analysis over the battery runner, the three suites, eight changes' gate notes, TDR-0081 and TDR-0096, and nine probes executed on the pinned runtime; this record)"
    - "@readiness-reviewer (pre-code reading round 1, RFIND-01 to RFIND-05: the missing-path behaviour, the import reach and the record's landing corrected this record's first reading; round 2, RFIND-06 and RFIND-07: the spawning tests the test-tree boundary left out, and a baseline the scan would have derived from the tree it scans, corrected its second reading)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-615 pull-request review)"
  performers:
    - "GH-615 PH-01 (the declared serial section, its existence check and its pins), PH-02 (the timeout declarations and the import-following check with its floor rule), PH-04 (the daemon and projects-performance diagnostics), PH-05 and PH-06 (the four pages, the doc-conformance pins and the changeset)"
    - "@pm (landed this record's first reading and its index row through the commit primitive in ab3f07490 and 870e29ee0 and its second reading in cef33375e, and revised the contract to cite this record through revision 49)"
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
  - "The pinned Bun version moves: the mechanics of D-1 are re-probed by execution before the section is trusted, because the ignore flag's replacement of the bunfig list, the one-glob-per-occurrence rule, the sorted execution order and the silent missing path are observed behaviour, not documented contracts."
  - "A test that spawns is observed to time out at its declared value on an admissible host: the 30 000 ms floor is re-decided from the recorded slow-down ratio."
  - "PH-02's base-red scan reports a count or a helper-reach that the marker set cannot see: the check's rules are widened or its bound is restated."
  - "A test that reaches a spawn only through product code or another script, outside the check's three roots, is observed to time out on the runner's default: the scan's boundary is re-decided."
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
    - "packages/testkit/src/commit/git-repo.ts"
    - "packages/testkit/src/commit/index.ts"
    - "scripts/build-binary.ts"
    - "tests/checks/artifact-identity.test.ts"
  diagrams: []
  decisions: ["TDR-0081", "TDR-0094", "TDR-0096"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# TDR-0097: The Gate Battery Runs Its Declared Wall-Clock Budget Suites in One Final Serial Child, and Every Test That Spawns a Process or Invokes a Build Declares Its Own Timeout — The Section Removes the Battery's Own Load and Leaves the Verdict the Host's

> **Traceability.** Change GH-615 (milestone M6: Efficient change delivery), a `fix`. Contract OQ-01 asks whether the serial wall-clock budget section and the per-test timeout policy are recorded beyond TDR-0096; its accepted default routes them here on the PM's brief, and the record is its answer. **This is the record's third reading.** The first was written on 2026-12-20 from contract revision 2, before pre-code reading, at branch head `64b51697b`, and landed in `ab3f07490` with its index row in `870e29ee0`. Pre-code reading round 1 then returned NOT_READY with five findings (RFIND-01 to RFIND-05), and contract revision 46 absorbed them: a declared path that matches no file does not fail the child when another named file matches, so the runner verifies each declared path itself; the timeout scan follows relative imports; the 30 000 ms floor is enforced over an explicit preserved baseline; a failed p95 names its numbers as a failed maximum does; and this record has landed. The second reading matched revision 46 and landed in `cef33375e`. Pre-code reading round 2 then returned NOT_READY with two findings, and contract revision 49 absorbs them. RFIND-06: the scan's reach stopped at `tests/**` and left a reproduced class of spawning and build-invoking tests on the runner's default that no section of the contract or of this record named, so the closure now extends into the two support roots those tests cross. RFIND-07: a preserved baseline enumerated by the scan from the tree it scans admits every sub-floor declaration it meets, so the baseline is now fixed data in the check. Revision 49 cites this record in DEC-01, DEC-02, DEC-03 and DEC-05, answers OQ-01 with it, and declares it and its index row read-only for implementation. This revision is rewritten to match, on the PM's brief, before any code of the change exists. Its sources are the contract at revision 49 (DEC-01 to DEC-06, OQ-01 to OQ-03, NG-01 to NG-05, AC-01 to AC-06, VFACT-01 to VFACT-15, PROOF-01 to PROOF-08), the PM's intake note, both readiness rounds' records, eight earlier changes' gate notes, TDR-0081 and TDR-0096, and this author's own reads (lexical, two closure reads under `tests/**`, one extended) and nine probes. Every line reference was read on 2026-12-20 and its file confirmed unchanged since, at branch head `ef5b28876`, whose last write of the contract is revision 49's `6dbe24ea5` and where every product, test and page path outside the change folder is byte-identical to the base `b35cc5f44`. It is `Proposed`; `decision_date` stays null until the owner accepts it at the GH-615 pull-request review. The record decides; it delivers nothing.

## Context

**The gate.** The test step of `pnpm check` is `bun run scripts/gate/battery-durations.ts run`, preceded by `pretest`, which builds (`package.json:14,27`). The runner passes the changeset pre-check once, truncates the timing file, and spawns exactly one `bun test` child with `--timings=<scratch path> --update-timings` (`scripts/gate/battery-durations.ts:29,482,617-629`), then renders the per-file table (TDR-0081 D2). The gates page and the testing rule state that single child (`doc/spec/features/feature-quality-gates-and-pr.md:68,184`; `.ai/rules/testing-strategy.md:58-63`). `bunfig.toml`'s `[test]` carries `root`, `pathIgnorePatterns = ["tmp/**", "node_modules/**", "**/dist/**"]` and `preload`, and no timeout (`bunfig.toml:1-11`), so a test without its own declaration runs under Bun's 5 000 ms default.

**Bun 1.4.4, measured.** This author ran nine probes on the pinned runtime (References; the evidence table carries each). Five results shape this decision:

- A `[test] timeout` key in `bunfig.toml` is ignored, while the command-line `--timeout` is honoured (probe 1; the contract's VFACT-07 found the first).
- `bun test` runs test files one at a time in one process (probe 2); `--max-concurrency=1` changes nothing for files and serializes `test.concurrent` tests (probe 3).
- `--path-ignore-patterns` **replaces** `bunfig.toml`'s `pathIgnorePatterns` instead of extending it, and takes one glob per occurrence (probes 4 and 5).
- A second child's rows merge into the first child's timing file, and a red child still writes its row (probe 6).
- A named path that matches no file is a filter, not an error, when another named file matches: beside two real files a missing path changes nothing and the child exits 0; named alone, it exits 1 (probe 9; contract VFACT-07 records the same).

**The three suites.** None of them spawns a process (a search over the three files): each is work that waits, or long work in one process.

- TC-DAEMON-121 starts the daemon's command function in-process, waits one real 20 ms tick, delivers SIGTERM and measures against the delivered real clock, whose cancellation split is a poll of at most 250 ms. It asserts a maximum cancellation of 250 ms and a maximum stop of 1 000 ms over five samples with two bare assertions, prints the samples as one JSON line and declares no timeout (`tests/behaviour/daemon-foreground-stop-latency.test.ts:2-9,83,104,127,131-132`). At a load average of about 6 on 16 CPUs it measures 232.64 to 234.86 ms: about 15 ms, 6 per cent, under its budget (probe 7).
- TC-PROJ-037 asserts p95 at most 500 ms for text and json, 4 000 ms at 200 entries and 10 ms for maintenance, under a positional 120 000 ms timeout; its four p95 assertions are bare and name no number on failure (`tests/behaviour/projects-performance.test.ts:54,93-94,104,147,202,230`).
- TC-PARITY-003 runs the full registry twice under a 60 000 ms timeout (`tests/conformance/dispatch/dispatch-parity-battery.test.ts:142-146,285`); its suite ran in 6.12 s alone at a load average of about 5 (probe 7).

TDR-0096 scoped its load-robust rule to pure in-process folds and left work that waits or spawns to a new decision (`doc/decisions/TDR-0096-load-robust-performance-gates.md:355,377`; contract VFACT-13). This is that decision, and it does not convert these suites: a daemon's stop latency is an elapsed-time property of the product, which process CPU time does not measure.

**The trigger.** Eight changes' gate notes record a red aggregate on unchanged code, and how each red was answered:

- TC-DAEMON-121 failed four times against its 250 ms budget on unchanged code, and passed when next run: 250.27 ms (`chg-GH-346-pm-notes.yaml:416-419,432-434`), 256.95 ms (`chg-GH-350-pm-notes.yaml:727-730`), 250.98 ms for one sample of five, with "base latency ~232ms vs the 250ms bound leaves ~7% headroom, thin under parallel load" (`chg-GH-394-pm-notes.yaml:826-829,842-846,854-855`), and 251.498 ms (`chg-GH-424-pm-notes.yaml:372-375`).
- TC-PROJ-037 failed at p95 651 ms against 500 ms in one aggregate and TC-PARITY-003 at its 60 s timeout in another, each passing in isolation (`chg-GH-532-pm-notes.yaml:70`); in one aggregate at load 10 to 18 TC-PARITY-003 timed out at 80 445 ms and "standalone under load 16.72 timed out at 110827ms" (`chg-GH-568-pm-notes.yaml:88`); elsewhere it "timed out at 60s in isolation, passing in ~141s once its explicit timeout was raised" (`chg-GH-438-pm-notes.yaml:136`).
- On a host at load about 32 "Bun's default 5s per-test timeout yields 12 failures", and a preflight rerun failed at the default "because the shared host exceeded Bun's 5s default timeout for TC-ECON-071; preflight's confined command environment drops BUN_OPTIONS" (`chg-GH-571-pm-notes.yaml:70,79`).
- The answers were reruns, `BUN_OPTIONS=--timeout=15000` and `=180000` (`chg-GH-532-pm-notes.yaml:70`; `chg-GH-571-pm-notes.yaml:82`), and accommodations "outside tracked files": a PATH `bun` wrapper exporting `BUN_OPTIONS=--timeout` and a preload raising every timeout to at least 900 s, while "the prior-identity hermetic guard spawns child suites with replaced env stripping BUN_OPTIONS" (`chg-GH-438-pm-notes.yaml:136`).

Each red turned the aggregate red for a change that had not touched the code under test, and on that host the bounds that actually ran were not the committed ones.

**The tree.** By lexical search on 2026-12-20, `tests/` holds 1 984 test files; 137 name a spawn API; 87 declare a per-test timeout (22 in the `{ timeout: n }` form, 71 in the positional third-argument form); 104 spawn-naming files declare none; 26 support files under `tests/`, not themselves tests, name a spawn API, so a test can spawn without naming one. The pre-code reading's import closure (contract VFACT-06) finds 196 further test files that name no spawn API, reach a support module that does through relative imports and declare no timeout (114 at one import level; 5 under `tests/golden/`, 1 under `tests/boundaries/`): `tests/fixtures/projects/temp-repos.ts` calls `spawnSync` and is imported by 48 test files, 37 of them without a timeout. A second read by this author, with its own marker and import rules, finds 207. Both stop at the `tests/` boundary, and pre-code reading round 2 showed what that boundary leaves out: two support roots outside it that tests demonstrably cross. `packages/testkit/src/commit/git-repo.ts:78` runs `git` through `execFileSync` for every test that builds a temporary repository through the test harness; `scripts/build-binary.ts:80,127` runs `git` and `bun build --compile` for every test that calls `compileArtifact`. A third read, extending the closure into `packages/testkit/src/**` and `scripts/build-binary.ts`, finds 386 test files in reach and 321 without a timeout (the contract's read; this author's re-run of the same extension gives 385 and 322), 11 files more than the `tests/**` closure: among them `tests/behaviour/git-adapter-committed-blob.test.ts`, `tests/behaviour/lint-change.test.ts` and the build-invoking `tests/checks/artifact-identity.test.ts`, each without a timeout anywhere in the file. The tree also holds test timeouts below 30 000 ms already: 20 000 ms test timeouts in five files and, by three reads, nowhere else at test level. No check asks the question, and no `packages/*/test/**` directory exists today.

**Why now.** TDR-0081's battery has had one child since GH-424. This change makes it two and adds the first rule about how a test is written that a check enforces. TDR-0096 settled the pure-fold half of the same problem on 2026-12-19 and named this half as a new decision. A rule about to bind every lane and every new test should be a decision somebody can cite, with its limits written down.

## Problem Framing (Clarified)

**Three decision questions.**

1. **Execution.** Where do suites whose verdict is an elapsed-time assertion over work that waits or runs long run, so that the battery's own work is not what carries them over?
2. **Bounds.** What bounds a test that spawns a process or invokes a build, so that a slow host yields a verdict about the product rather than the runner's default, and what keeps that true for the next test anybody writes?
3. **Boundaries.** What does the answer fix, and what does it leave to #582 and to TDR-0096's family?

**Root cause versus symptom.** The symptom is a red aggregate on unchanged code. Why red? Elapsed-time assertions and the 5 000 ms default were crossed. Why, with the code unchanged? The host was busy. Why did a busy host decide the verdict? Because these tests measure wall clock for work that waits or runs for seconds, and their bounds (a 5 000 ms default; a 250 ms budget with 15 ms of headroom) were sized on a quiet host. Why was that tolerated? Because the bounds were lifted off the tree, by environment variable, wrapper and preload, one host at a time. Root cause: the bounds that decide verdicts are not the committed ones, and the budget suites run inside the same process as the rest of the battery.

**One correction to the ticket's premise.** The ticket asks that the budget suites not share cores with the rest of the battery. On Bun 1.4.4 no sibling test of the same battery ever ran beside them: `bun test` runs one test file at a time in one process (probe 2). What a budget suite shares with its own battery is the process (the heap, garbage collection and just-in-time state of about sixteen thousand earlier tests, and any child process an earlier test left running) and the host, with every sibling lane's battery. The notes separate the two terms: run standalone, with no battery of its own sharing anything, TC-PARITY-003 still timed out at 110 827 ms under load 16.72. No note measures what the battery itself adds.

**What this decision is not.** It is not a widening of any budget, a shortening of any sleep or a skip. It is not a conversion of these suites to CPU time: TC-DAEMON-121's budget is an elapsed-time property of the product, and a CPU-time assertion would state a different budget. It is not a cross-lane concurrency limit (#582), not a change to `bunfig.toml`, the CI workflows or the product, not the park-decision clock injection (contract DEC-04), which is the change's determinism fix and stays the contract's, and not a proof that every test in the tree that spawns declares a timeout: that is proven for what the check's scan reaches and stated as a limit for the rest (D-2).

**Scope of the claim.** The record decides the battery's execution shape for declared budget suites, the per-test timeout rule and its enforcement, what a failed bound reports, and the limits of all three. The list's membership, the check's marker set, import rules and three roots, the baseline's five members, the numbers of the pages and the pins are the contract's.

## Constraints (Hard Requirements)

> **Table stakes:** no new dependency, package or tool; TC-SPEND-011 and TDR-0096's rule, the CI workflows, the product, prompts and commands are untouched; no test is skipped; the gate stays inside `pnpm check`. Every alternative below keeps them, so they are not listed per constraint.

### C-1: The default battery runs every suite, the declared ones last

- **Statement:** A full run executes every suite exactly once: a main child that excludes the declared budget suites, then one final serial child that runs exactly those suites; a declared suite that is missing fails the run by name. No suite is skipped, duplicated, silently dropped or moved behind an opt-in flag.
- **Source:** AC (ticket GH-615 acceptance criterion 1; contract AC-01, DEC-01, DEC-02) + prior decision (TDR-0081 C-4: no second execution of a test)
- **Verification:** test (the behaviour case through the injected child runner and existence seam)
- **Negotiable:** no

### C-2: Nothing stated is widened

- **Statement:** No asserted budget, declared timeout or sleep changes: 250 ms, 1 000 ms, 500 ms, 4 000 ms, 10 ms, 60 000 ms and 120 000 ms stay as they are.
- **Source:** AC (ticket GH-615; contract NG-03, AC-04)
- **Verification:** test + code review (the diff touches no asserted number)
- **Negotiable:** no

### C-3: Every test that spawns or builds declares a timeout, and a check proves it

- **Statement:** Every test under `tests/**` (and `packages/*/test/**` when present) that spawns a process or invokes a build, directly or through a support module reached by relative imports under `tests/**` or into the support roots `packages/testkit/src/**` and `scripts/build-binary.ts`, declares an explicit positive per-test timeout in either Bun form. A check scans the tree and follows those imports, fails naming each file and test that does not, fails on a planted timeout-less control that spawns directly, on one that spawns only through a helper under `tests/**` and on one that reaches a spawn only through a support root, and fails a newly declared timeout below 30 000 ms.
- **Source:** AC (ticket GH-615 acceptance criterion 2; contract AC-02, API-4)
- **Verification:** test
- **Negotiable:** no

### C-4: A slow host yields a verdict, never the runner's default

- **Statement:** No test that spawns or builds relies on the runner's default. A failed bound in the daemon latency test names the measured maximum, the budget and the declared timeout while preserving its per-sample record, and a failed p95 in projects-performance names the measured p95, the budget and its declared 120 000 ms.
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

- **Driver:** `@decision-advisor`, on the PM's brief and contract OQ-01's accepted default; OQ-01 is answered by this record.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-615 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@pm` (the ticket intake and the brief); `@contract-author` (contract revisions 2 to 49); `@readiness-reviewer` (pre-code reading round 1, RFIND-01 to RFIND-05, and round 2, RFIND-06 and RFIND-07); `@decision-advisor` (repository analysis, three closure reads, nine probes and this record).
- **Required reviewers:** `@reviewer`; the human owner at the GH-615 pull-request review. The first reading preceded pre-code reading; round 1 (2026-12-20, against contract revision 32 at head `ab3f07490`) returned NOT_READY with five findings, each of which corrected or completed a part of that reading, and round 2 (2026-12-20, against revision 47 on tree `db99cee4d`) returned NOT_READY with two, each of which corrected a part of the second; this revision absorbs both rounds before any code exists. The change is `phased`, and its review reads this record. No `@decision-critic` pass is commissioned: this is an R2 record whose load-bearing facts are delivered tests, delivered source, eight changes' own records and executed probes. If the owner or the reviewer treats either precedent as R3, an independent challenge is owed at the pull-request review and is **not claimed here**.
- **Performers:** GH-615 PH-01, PH-02, PH-04, PH-05 and PH-06; `@pm` landed the record's first reading and its index row through the commit primitive (`ab3f07490`, `870e29ee0`) and its second reading (`cef33375e`), and revised the contract to cite this record. Implementation does not edit this record: contract PH-05 and PH-06 declare it and its index row read-only.
- **Informed:** developers and lanes running `pnpm check`; authors of a new test that spawns; the GH-575 family and #582.

**Type and rigor note.** TDR: build and test tooling inside the battery TDR-0081 delivered, with no structure, boundary or record kind added; the caller fixed the type. It is **R2, not R1**: it sets two precedents every lane inherits (the battery's shape, and the first tree-wide test-authorship rule a check enforces), and the ticket's own requirements (no widening, no skipping) are constraints that alternatives must be screened against. It is **not R3**: it reverses by editing one runner file and one check and by reverting mechanical test edits, it writes no durable byte and adds no dependency, and the mechanisms it depends on are measured rather than argued, as its own correction by execution shows. `blast_radius` is `team`; `reversibility` is `easy`.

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
| A child runs its named files in sorted order whatever the argument order, with and without `--max-concurrency=1`. | FACT (executed, probe 8; VFACT-07 independently) | References, probe 8 | The declared order would be the execution order. | High |
| A named path that matches no file is a filter, not an error, when another named file matches: beside `x` and `y`, `nope/missing.test.ts` leaves a child that exits 0 after two files, as a bare, `./` or first-position argument and under `--max-concurrency=1`; named alone, it exits 1. | FACT (executed, probe 9; the pre-code reading found it by RFIND-01 and VFACT-07 records it) | References, probe 9 | A stale declaration would be red by itself and the runner would need no existence check. This record's first reading said so; that was wrong. | High |
| With `--update-timings` a second child's rows merge into the first child's file, and a red child writes its row. | FACT (executed, probe 6; TDR-0081 D2 records the merge) | References, probe 6 | The report would need a merge step of its own. | High |
| Nine `*.test.ts` files sit under `node_modules/` in this checkout; none under `**/dist/**`, and under `tmp/` only this author's probe files while they existed. | FACT (`find`, 2026-12-20) | this author's search | Dropping the bunfig list would rescan nothing today. | High today |
| TC-DAEMON-121 declares no timeout, asserts 250 ms and 1 000 ms over five samples on the real clock with two bare assertions, and measured 232.64 to 234.86 ms and 232.66 to 234.99 ms at load about 6. | FACT (the suite read and executed, probe 7; VFACT-05) | `tests/behaviour/daemon-foreground-stop-latency.test.ts:83-132` | The margin statement of D-4 would not hold. | High |
| TC-PROJ-037 and TC-PARITY-003 declare 120 000 ms and 60 000 ms in two syntactic forms; TC-PROJ-037's four p95 assertions are bare; none of the three suites names a spawn API. | FACT | `tests/behaviour/projects-performance.test.ts:93-94,104,147,202,230`; `tests/conformance/dispatch/dispatch-parity-battery.test.ts:142-146,285`; a search over the three files | The suites would be TDR-0096's family's to convert if they spawned, and the scan would be simpler if one form existed. | High |
| TC-PARITY-003's suite ran in 6.12 s alone at a load average of 5.3, against 80 445 ms in an aggregate and 110 827 ms standalone at load 16.72 in GH-568, and about 141 s in GH-438. | FACT (6.12 s executed by this author, probe 7; the other figures are the notes' and were not re-run) | `chg-GH-568-pm-notes.yaml:88`; `chg-GH-438-pm-notes.yaml:136` | The host would not be the dominant term. | High for the figures |
| Eight changes' gate notes record the reds and the accommodations quoted in Context. | FACT (the notes; not re-run) | `chg-GH-346-pm-notes.yaml:416-419,432-434`; `chg-GH-350-pm-notes.yaml:727-730`; `chg-GH-394-pm-notes.yaml:826-829,842-846`; `chg-GH-424-pm-notes.yaml:372-375`; `chg-GH-532-pm-notes.yaml:70,73`; `chg-GH-568-pm-notes.yaml:88`; `chg-GH-571-pm-notes.yaml:70,79,82`; `chg-GH-438-pm-notes.yaml:136` | The defect would be rarer or smaller than stated. | High |
| Lexically, 1 984 test files; 137 name a spawn API; 87 declare a timeout in either form; 104 spawn-naming files declare none; 26 support files under `tests/` name a spawn API; no check asks. | FACT (lexical search, 2026-12-20) | this author's search; contract VFACT-06 | C-3 would be satisfied already, or far larger than estimated. | High |
| 196 further test files name no spawn API, reach one through relative imports and declare no timeout (114 at one import level; 5 under `tests/golden/`, 1 under `tests/boundaries/`); `temp-repos.ts` is imported by 48 test files, 37 without a timeout. A second read by this author, with its own marker and import rules, gives 207, 128, 4 and 1. A third read extends the closure into `packages/testkit/src/**` and `scripts/build-binary.ts` and gives 386 test files in reach and 321 without a timeout, 11 newly reached (the contract's read; this author's re-run of the same extension gives 385 and 322 and the same 11 files). | FACT (three static reads, 2026-12-20, each an over-approximation of runtime reach) | contract VFACT-06; `readiness-review/readiness-iter-1.md` and `readiness-iter-2.md`; this author's re-reads | The edit set would be about a third the size, and `tests/golden/` and `tests/boundaries/` would hold no spawn-reached test; with the `tests/**` boundary alone, eleven reproduced files would stay on the runner's default behind a green check. | High for the order of size; the exact count is the check's |
| Test timeouts below 30 000 ms already exist: 20 000 ms test timeouts in five files, one of which names a spawn API, and no other test-level declaration below the floor. | FACT (lexical search, 2026-12-20; the contract author's read and pre-code reading round 2 agree) | `tests/checks/daemon-bounds.test.ts:102`; `tests/golden/watchdog-output.test.ts:167`; `tests/behaviour/watchdog-envelope.test.ts:154,179`; `tests/behaviour/dispatch-production-worktree.test.ts:650,1493,1537`; `tests/behaviour/watchdog-teardown.test.ts:107,127,149,186,202,255,268,281`; contract VFACT-06, PROOF-08; `readiness-review/readiness-iter-2.md` | The floor would need no baseline, or would preserve a sub-floor declaration no one has seen. | High |
| The route into the test harness crosses a `.js`-suffixed relative specifier: `packages/testkit/src/commit/index.ts:13` exports from `./git-repo.js`, which resolves to `git-repo.ts` under this repository's `moduleResolution: bundler`. A scan that resolves such a specifier to no file reaches 6 of the 11 newly reached files (380 test files in reach, 317 without a timeout); with the mapping it reaches 11 (385 and 322). Under `tests/**` alone the mapping changes no count. | FACT (this author's two closure reads, 2026-12-20) | `packages/testkit/src/commit/index.ts:13`; `tsconfig.base.json:12`; this author's reads | The check would be green with five files that reach `git` through the test harness unseen and on the runner's default. | High for the direction; one instrument, so the count is the check's |
| A literal dynamic `import()` is the only route to a spawn marker for four test files: `tests/behaviour/closeout-worktree.test.ts:64`, `tests/behaviour/dispatch-lane-cap.test.ts:156`, `tests/behaviour/change-write-transaction.test.ts:177` and `tests/behaviour/watchdog-liveness.test.ts:137`. The first three declare no timeout. | FACT (this author's closure reads with and without the dynamic edge, 2026-12-20; no test was executed) | this author's reads; `tests/fixtures/commit/harness.ts:254-257`; contract PROOF-02 `notProven` | A scan that follows static imports only is green with three spawning files on the runner's default. | High for the four files |
| An elapsed-time assertion sits outside the declared list: state-fence-wait asserts elapsed time at most 400 + 60 ms and 8 000 + 60 ms, and went red at 10 712 ms in GH-532. | FACT | `tests/behaviour/state-fence-wait.test.ts:353,376`; `chg-GH-532-pm-notes.yaml:70` | The declared list would be complete over the tree's elapsed assertions. | High |
| TDR-0096 scopes its rule to pure folds, leaves work that waits or spawns to a new decision and converts neither TC-PROJ-037 nor TC-PARITY-003. | FACT | `doc/decisions/TDR-0096-load-robust-performance-gates.md:355,377,423`; contract VFACT-13 | This record would amend TDR-0096 instead of sitting beside it. | High |
| TDR-0081 C-4 adds no second test execution and lets no duration fail `pnpm check`; D2 reads durations from one battery run out of one timing file truncated before the run. | FACT | `doc/decisions/TDR-0081-gate-battery-duration-and-affected-selection.md:107-112,253-261` | A two-child battery would contradict a standing rule. | High |
| The ticket's text, its ten sibling lanes at load about 16 and its 22-record window are as the PM's intake relays them. | ASSUMPTION (this author did not read the ticket) | `chg-GH-615-pm-notes.yaml:19`; contract VFACT-11 | The documented load would rest on a second-hand reading. | Medium |
| #582 limits concurrent batteries to at most two per host, and the GH-575 family decides the other timing budgets. | ASSUMPTION (named by contract NG-02 and OQ-03 and by TDR-0096 D-4; neither has a folder or a commit in this checkout on 2026-12-20) | the contract; `chg-GH-615-pm-notes.yaml:19` | D-4's residual would be assigned to a change that does not exist. | Medium |
| A 30 000 ms declaration covers the slow-down a process-spawning test suffers on the shared host. | ASSUMPTION (a judgement at six times the default; no run has recorded the ratio) | contract DEC-03, PROOF-08 | A test would still time out at its declared value on a loaded host. | Low |
| What the check itself flags. Two static reads under `tests/**` put the base-red set at about 300 files (104 lexical plus 196 or 207 helper-reached), and the extended read at about 320 (321 or 322 without a timeout); the check's own marker set, import resolution and declaration rules decide the count. | TO-CONFIRM | contract PROOF-02, PROOF-07 | A lane would size its remediation on a number the scan does not confirm. | - |
| What the declared suites measure under sibling-lane load once the section exists. | TO-CONFIRM (no run exists; the code does not exist) | contract PROOF-01 `notProven` | D-4's first claim is argued, not demonstrated, until a loaded run is recorded. | - |
| Why TC-PARITY-003 takes 6 s here and 110 to 141 s there. | TO-CONFIRM | the TC-PARITY-003 row above | The host term is a range, not a ratio. | - |
| Whether Bun keeps these flag semantics on the next pinned version. | TO-CONFIRM | `.bun-version` (1.4.4) | D-1's mechanics would need re-probing; PH-01's pins would fail loudly. | - |
| Whether the tests that reach a spawn marker only through product code or through another script spawn at run time. The readiness reading's reverse closure counts 195 and 20 such test files outside the check's roots; no plan step of GH-615 counts or samples them. | FACT for the static counts (`readiness-review/readiness-iter-2.md`, 2026-12-20); TO-CONFIRM for the run time | contract PROOF-02 `notProven` | A test of that class hangs or times out on the runner's default and the check is silent: the ticket's every test that spawns is not proven for it. | - |

The facts that carry this decision are read in one runner, one bunfig file, three suites, two records and eight changes' notes, and nine probes this author ran on the pinned runtime. The ticket, #582 and the GH-575 family are disclosed as assumptions because this checkout cannot show them. What no one has yet measured (the check's own count, whether the tests outside its three roots spawn at run time, the loaded-host verdict, the slow-down ratio) is `TO-CONFIRM` with an owner below, not waived.

## Mental Models & Techniques Used

- **First principles.** What is a per-test timeout for? To end a hang. A bound meant to catch a hang has no business sitting near the honest duration, and no business living anywhere but beside the test it bounds. The runner's 5 000 ms is a hang guard sized for a unit test, applied to tests that start processes.
- **5 Whys.** The aggregate is red. Why? Elapsed assertions and the default were crossed. Why, unchanged code? The host was busy. Why did the host decide? The verdicts are wall clock and the bounds were quiet-host sized. Why was that tolerated? The bounds were lifted off the tree. Root cause: the bounds that decide are not the committed ones.
- **Inversion.** What makes a battery red on unchanged code? A bound tight to the honest duration; a bound that lives off the tree; a bound that applies on one invocation path only (the battery) and not on another (a direct run, preflight's confined command); a rule nobody checks.
- **Second-order thinking.** A timeout lift teaches the next lane to lift the timeout. A declared floor makes a hang cost more. Mechanical edits across a hundred files collide with every lane in flight. A static check can flag a file that imports a helper and never spawns in a timed test, and miss a test that spawns through a dynamic import. A measured claim reaches as far as its probe: one missing path alone exits 1, and beside two real paths it exits 0.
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
- **Constraint compliance:** Passes C-2, C-5 and C-6. Fails C-1: there is no serial section. Fails C-3: 104 spawn-naming files and about 200 more under `tests/**` (about 220 once the two support roots are followed) that reach a spawn through an imported support module declare no timeout, and nothing asks. Fails C-4: twelve failures at the default at load about 32, and the daemon latency test carries neither a timeout nor a message.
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
- **Summary:** One ordered declaration in the runner drives a main child's exclusion and one final serial child, and the runner refuses a missing declared path by name before that child spawns. Every test that spawns a process or invokes a build, directly or through an import, declares its own timeout, and a check with four planted controls fails any that does not within its three roots. A failed bound in either elapsed-time suite names its three numbers. `bunfig.toml` is unchanged.
- **Constraint compliance:** C-1 by two children over disjoint file sets and a runner that verifies every declared path through an injectable seam and fails the run naming a missing one, because Bun 1.4.4 passes a missing named path beside a matching one (probe 9). C-2 by touching no asserted number and no existing declaration. C-3 by declarations in the tree and a check that follows relative imports under `tests/**` and into `packages/testkit/src/**` and `scripts/build-binary.ts`, enforces the floor outside a fixed five-file baseline held as check data and proves its own sight with four planted controls. C-4 by a declared timeout and a message naming the measured value, the budget and the timeout in both elapsed-time suites. C-5 by one pre-check, a timing file the second child merges into (probe 6) and the first non-zero child code. C-6 by leaving `bunfig.toml`, the product and the workflows untouched.
- **Driver fit:** Best on 1, 2, 4 and 7; good on 3 and 6; weakest on 5.
- **Pros:** The bounds that decide are the committed ones, on every invocation path, and a red says which of three things happened.
- **Cons:** The declared suites' verdicts stay the host's; the mechanical edits are wide; the main child's exclusion carries a coupling to `bunfig.toml`.
- **Why chosen:** It is the only alternative that keeps every suite in the default battery, bounds every spawning test in the tree and widens nothing.

## Decision

- **Decision:** Alternative 5, in D-1 to D-4. The execution shape is D-1, the timeout rule is D-2, what a failed bound reports is D-3, and the limits of all three are D-4.
- **Rationale (tied to drivers):** A failed bound names its three numbers (driver 1). Every bound that decides a verdict lives in the tree (driver 2). It uses four facilities of the pinned runtime (two flags, the per-test timeout option and the timing file) and one check (driver 3). The rule holds without being remembered because four planted controls fail the check when it stops seeing (driver 4). It is one declaration and one rule a reader can restate (driver 6), and the reds of Context stop costing batteries (driver 7). It is weakest on driver 5, and D-4 says so.
- **Decider:** The human owner, at the GH-615 pull-request review. This record is `Proposed` and grants no authority until then.
- **Conditions for revisit:** The `revisit_triggers` of the front matter; the first is a declared suite red on unchanged code inside the section at an admissible load.

### D-1: The serial section — one declaration, two children, one existence check (contract DEC-01, DEC-02)

The runner declares one ordered list of wall-clock budget suites (today `tests/behaviour/daemon-foreground-stop-latency.test.ts`, `tests/behaviour/projects-performance.test.ts` and `tests/conformance/dispatch/dispatch-parity-battery.test.ts`). A full run is two children over disjoint file sets: the main `bun test` child with the timing flags, an exclusion for each declared path and the three `bunfig.toml` ignore patterns restated, then one final child `bun test --max-concurrency=1 <declared paths>`. Before the final child spawns, the runner verifies through an injectable existence seam that every declared path exists, and fails the run with a non-zero code naming the missing one. The pre-check runs once before either child, the first non-zero child code is the run's exit code, the timing report carries every file once, `run-affected` routes a selected declared suite to the same final child, and the declared order is printed or exported.

**What D-1 requires of its implementation, measured on the pinned runtime.** Five behaviours of Bun 1.4.4 carry D-1. The first four were beyond the contract's single-file probe at revision 2 and are this record's finding; the fifth corrected this record's first reading. Contract revision 49 records all five in VFACT-07:

1. **The exclusion flag replaces, it does not extend.** `--path-ignore-patterns` discards `bunfig.toml`'s `pathIgnorePatterns` (probe 4). A main child that passes only the declared suites rediscovers `tmp/**`, `node_modules/**` and `**/dist/**`, which hold nine dependency test files today. The main child carries the three bunfig patterns beside the declared suites; that restatement is a coupling to `bunfig.toml`, and PH-01 pins it.
2. **One glob per occurrence.** A repeated flag or a brace glob excludes several files; a comma-joined or space-separated list excludes none (probe 5).
3. **The order is declared, not executed.** The final child runs its named files in sorted order whatever the argument order (probe 8). "Declared order" is the order of the declaration and of the arguments the behaviour test observes; no page may claim an execution order Bun does not give.
4. **The report needs no merge step.** A second child's rows merge into the first child's file when nothing truncates it between the children (probe 6); the runner truncates once, before the first child, as TDR-0081 D2 already requires.
5. **A missing declared path is silent beside a matching one.** Bun treats a named path that matches no file as a filter when other named files match: `bun test x.test.ts y.test.ts nope/missing.test.ts` exits 0 having run two files, in the bare and the `./` form and under `--max-concurrency=1`; only a command whose every named path is missing exits 1 (probes 8 and 9). A renamed declared suite would be excluded from the main child, match nothing in the final child and leave the run green. The runner therefore does not lean on the child's exit code: it verifies every declared path through an injectable existence seam before the final child spawns and fails the run naming the missing path, and the behaviour case drives that seam both ways (contract AC-01, PROOF-01, TC-01).

### D-2: The per-test timeout rule — declared where it binds, checked with four controls (contract DEC-03)

1. **Scope.** Every test under `tests/**` and, when the directory exists, `packages/*/test/**` that spawns a process or invokes a build, directly or through a support module reached by relative imports under `tests/**` or into two support roots outside it, the dev-only test harness `packages/testkit/src/**` and `scripts/build-binary.ts`, declares an explicit positive per-test timeout in either Bun form, the `{ timeout: n }` option or the positional third argument. A test that neither spawns nor builds nor imports a module that does is untouched and keeps the runner's default. **The scan stops at those roots.** It follows no bare workspace specifier (`@delivery-os/…`), no other module under `packages/` and no other script, so a test that reaches a spawn only through product code or through another script is outside it: the readiness reading's reverse closure counts 195 and 20 such test files, and whether they spawn at run time was not established (contract PROOF-02's `notProven`). **Why the boundary moved.** The second reading of this record fixed the scan's reach at `tests/**` and read as covering every spawning test. It did not. Pre-code reading round 2 reproduced what that left out and what was certain: `tests/behaviour/git-adapter-committed-blob.test.ts` and `tests/behaviour/lint-change.test.ts` run `git` through `packages/testkit/src/commit/git-repo.ts:78`, and `tests/checks/artifact-identity.test.ts` calls `compileArtifact`, which runs `git` and `bun build --compile` at `scripts/build-binary.ts:80,127`: three files and six tests, one build-invoking, with no timeout anywhere in the file. Two closures were open: keep the boundary and record the class it leaves out, or extend it into the roots the reproduced tests cross. The contract takes the second for what is demonstrated and the first for what is not. The certain part is now inside the scan; the unconfirmed part is a stated limit (D-4, Negative Outcomes, Unresolved Questions), not a claim.
2. **Values.** A declared value is its author's statement and is preserved (60 000 ms and 120 000 ms in the three suites). A new declaration is at least 30 000 ms, and the check enforces it: a planted newly declared sub-floor timeout fails the scan (contract PROOF-08, TC-07). The floor does not reach declarations that already exist below it. **They are a fixed baseline of five files, held as data in the check and never read from the tree it scans**: `tests/checks/daemon-bounds.test.ts`, `tests/golden/watchdog-output.test.ts`, `tests/behaviour/watchdog-envelope.test.ts`, `tests/behaviour/dispatch-production-worktree.test.ts` (which names a spawn API) and `tests/behaviour/watchdog-teardown.test.ts`, each by file, declaration and 20 000 ms value. The live scan accepts exactly those members and rejects any other declaration below the floor, a test in another file set to 20 000 ms included (contract DEC-03, API-4, PROOF-08). The second reading of this record left the baseline's form open and recommended that the scan enumerate it from the tree. Pre-code reading round 2 showed that recommendation to be empty (RFIND-07): a baseline derived from the tree it scans admits every sub-floor declaration it meets, so the live floor binds nothing while every clause of its proof still holds. It is withdrawn. **The floor is a judgement, six times the default, not a measured ratio.** The one slow-down this record can compute is larger: the parity suite at 6.12 s here and 110 827 ms standalone under load 16.72, about eighteen times. A 30 000 ms declaration therefore moves the boundary where a slow host becomes a timeout; for a test whose quiet duration exceeds about 1.7 s on such a host it does not remove it.
3. **Enforcement.** One check scans the tree for the spawn and build markers (the `node:child_process` spawn and exec APIs, `Bun.spawn`, `Bun.$` and build invocations) and resolves relative imports transitively under `tests/**` and into `packages/testkit/src/**` and `scripts/build-binary.ts`, so a test that reaches a spawn only through an imported support module, the test harness's git helper or the build entry is covered: `tests/fixtures/projects/temp-repos.ts` calls `spawnSync` and is imported by 48 test files, 37 without a timeout; `packages/testkit/src/commit/git-repo.ts:78` calls `execFileSync` on `git` and is reached directly or through `tests/fixtures/commit/harness.ts`, `tests/fixtures/contract/policy/harness.ts` and `packages/testkit/src/commit/index.ts`. **Two resolution rules carry that reach, and both are this author's measurement.** First, a `.js`-suffixed specifier is a relative import: `packages/testkit/src/commit/index.ts:13` exports from `./git-repo.js`, which resolves to `git-repo.ts` under `moduleResolution: bundler`; a scan that appends only `.ts` loses the five test files whose route runs through that entry (6 of the 11 newly reached files without the mapping, 11 with it). Second, a literal dynamic `import()` is a static edge: four test files reach a spawn only through one (`tests/behaviour/closeout-worktree.test.ts:64`, `tests/behaviour/dispatch-lane-cap.test.ts:156`, `tests/behaviour/change-write-transaction.test.ts:177` and `tests/behaviour/watchdog-liveness.test.ts:137`), the first three without a timeout. This author's reads and the contract's extended read followed that edge, and the contract's proof text lists dynamic imports among what the scan does not follow. A scan that holds to that sentence is green with those three files on the runner's default and counts three short of the read it cites; Unresolved Questions carries the choice. It requires a declaration on every test in a spawn-reaching file, fails naming each file and test, and proves its own sight with four planted controls: a timeout-less spawning test, a timeout-less test that spawns only through an imported helper under `tests/**`, a timeout-less test that reaches a spawn only through `packages/testkit/src/commit/git-repo.ts` or `scripts/build-binary.ts`, and a newly declared sub-floor timeout (contract AC-02, API-4, PROOF-02, PROOF-07, PROOF-08). It accepts both forms the tree already uses, the `{ timeout: n }` option and the positional third argument, or it flags 71 files that already declare. **The scan is static.** It proves a declaration, never that the declared value is enough (PROOF-02's `notProven`); it is an over-approximation of runtime reach that follows no bare workspace specifier, no computed import specifier and no data flow, so it can flag a file that imports a helper and never spawns in a timed test, and miss a test that spawns through a module outside its three roots. PH-02 declares the three support files read-only and names `tests/checks/artifact-identity.test.ts`, the one build-invoking file, for its explicit timeout.
4. **Why per test, in the tree.** A bound that decides a verdict must be readable where the test is written, must hold on every invocation path (the battery, a direct run, preflight's confined command, CI), and must not depend on a host's environment. Every accommodation in Context failed one of these: an environment variable, a PATH wrapper and a preload, one of which another guard strips from the child suites it spawns.

### D-3: What a failed bound reports (contract DEC-05)

The daemon latency test keeps its budgets and its five-sample shape, declares 60 000 ms, and on failure names the measured maximum, the budget and the declared timeout while printing each sample. The projects-performance suite keeps its 120 000 ms timeouts and its p95 budgets, and each failing p95 assertion names the measured p95, the budget and the declared timeout; today those four assertions are bare. The parity suite keeps its 60 000 ms timeout and its identity assertions untouched: its verdict is not an elapsed-time bound, so a timeout failure names the timeout and nothing is added. The rule binds every declared suite whose verdict is an elapsed-time bound: a red then says which of three things happened. The product exceeded its budget (measured above budget inside the serial section on a host at the load the pages admit). The host slowed the work (measured above budget with sibling batteries running). Or the test hung (the timeout ended it).

### D-4: The bounds — what this decision establishes and what it does not

1. **It removes the battery's own load, and that is a smaller thing than the ticket's wording suggests.** After the main child exits, the declared suites run in a fresh process in which no test of the same battery is running, because Bun 1.4.4 already ran them one at a time. What the fresh process buys (no heap, garbage-collection or just-in-time state carried from about sixteen thousand earlier tests, and no child process of the main child still awaited) is argued here, not measured; what the runtime's own loader and collector threads add is not measured either. The split costs one process start and no parallelism.
2. **It does not close the verdict to the host.** These suites assert elapsed time or wait on a real clock, and a sibling lane's battery still moves the measured value. TC-DAEMON-121 has about 15 ms of headroom and went red four times between 250.27 and 256.95 ms on unchanged code; TC-PARITY-003 timed out standalone at 110 827 ms under load 16.72 against its preserved 60 000 ms. On such a host the section does not turn them green. That term belongs to #582 and, budget by budget, to TDR-0096's family.
3. **It converts one class of reds from timeouts into verdicts.** A test that spawns and takes 5 to 30 s on a loaded host reports its assertion instead of the runner's default. A test that needs longer than its declared value still times out, by C-2.
4. **A declared timeout is a hang guard, not a budget.** It never passes a test that fails its assertion, because the assertion decides first. Raising it cannot mask an asserted regression; it can only let a hang run longer. A hung process-spawning test with a new declaration now costs up to its declared value (30 000 to 120 000 ms) instead of 5 000 ms; a declaration of the fixed baseline keeps its own value.
5. **The boundaries.** TC-SPEND-011 and TDR-0096's rule are untouched; no budget is widened; `bunfig.toml`, the CI workflows, prompts, commands and the product are unchanged. The timeout check reaches three roots (`tests/**`, `packages/testkit/src/**` and `scripts/build-binary.ts`) and no further, so the ticket's every test that spawns is proven for what the scan reaches and is a stated limit for the rest (D-2). The park-clock injection (contract DEC-04) is the change's determinism fix and not this record's object, although it answers the same kind of defect: a verdict that read the host instead of the product. #582 and the GH-575 family stay out of scope.
6. **TDR-0081 is not amended.** Its C-4 holds: each test executes once and no duration enters the verdict. Its renderer's input contract holds: one timing file in Bun's shape, truncated before the battery. The battery now reaches that file through two children, and PH-01 pins that each file appears once.

**Reversal.** Editing one runner file returns one child. Deleting the check case and the mechanical declarations returns the default. The pages return with PH-05's commit. Nothing durable changes in either direction.

### Constraint Compliance Attestation

The chosen alternative (ALT-5) satisfies every constraint C-1 to C-6. No accepted-risk exception is taken and no constraint is knowingly violated.

| Constraint | Attestation |
|---|---|
| C-1 | Two children over disjoint file sets; the declared suites run only in the final child; before it spawns, the runner verifies every declared path through an injectable existence seam and fails the run with a non-zero code naming the missing one, because Bun 1.4.4 exits 0 when only one of several named paths is missing (probe 9). |
| C-2 | No asserted number, sleep or existing declared timeout is edited; the diff is read for it at review. |
| C-3 | Declarations in the tree and a check that follows relative imports under `tests/**` and into `packages/testkit/src/**` and `scripts/build-binary.ts`, enforces the 30 000 ms floor outside a fixed five-file baseline held as check data, and fails on four planted controls (direct, helper-imported, support-root, sub-floor); three static reads put the base-red set at about 300 files under `tests/**` and about 320 with the support roots, and the check's own count is PH-02's base-red run (Unresolved Questions). |
| C-4 | The daemon latency test declares 60 000 ms and the projects-performance suite keeps 120 000 ms; a failed maximum and a failed p95 each name the measured value, the budget and the declared timeout; no spawning test keeps the default once the check is green. |
| C-5 | One pre-check before either child; the timing file is truncated once and the second child merges into it (probe 6); the first non-zero child code is the run's code; no duration is asserted. |
| C-6 | `bunfig.toml`, the product, the workflows, prompts and commands are not edited; the main child restates the bunfig patterns in its arguments instead. |

## Trade-offs & Consequences

### Positive Outcomes

- A test that spawns is bounded by a number in the tree, visible to its reader and the same on every invocation path.
- The declared budget suites run in a fresh process after the battery's own work is over, at the cost of one process start.
- A declared suite that is renamed or goes missing fails the run by name before the final child spawns, instead of running nowhere inside a green run.
- A failed bound in either elapsed-time suite names the measured value, the budget and the timeout, so a red distinguishes a regression, a slow host and a hang.
- The rule holds for the next author: a new test that spawns, directly or through an imported helper under the scan's three roots, and declares nothing or below 30 000 ms fails a check by name.
- No budget is widened, no test is skipped, `bunfig.toml` is untouched and no dependency is added.
- The precedent is written with its limits: the next reader knows the section removes the battery's load and not the host's.

### Negative Outcomes

- **The declared suites' verdicts stay the host's.** TC-DAEMON-121 has about 6 per cent of headroom and TC-PARITY-003 a 60 000 ms guard that a loaded host exceeds by nearly two times, section or not.
- **The mechanical edits are wide.** 104 spawn-naming files declare no timeout today, and the pre-code reading's import closure finds 196 more that reach a spawn through an imported support module (207 by this author's second read), across every `tests/` directory including `tests/golden/` and `tests/boundaries/`; following the two support roots adds 11 more files, `tests/behaviour/lint-change.test.ts` among them. Each edit is a conflict surface for every lane in flight at sync.
- **A hang costs more.** A hung process-spawning test now runs up to its declared value.
- **The main child's exclusion carries a coupling.** Because the flag replaces the bunfig list, the runner restates three `bunfig.toml` patterns; a bunfig edit must be mirrored or the main child's discovery changes silently unless PH-01 pins it.
- **The declared order is not the execution order.** A reader may credit `--max-concurrency=1` and the argument order with more than Bun 1.4.4 gives: files already ran one at a time, and in sorted order.
- **The declared list is hand-maintained.** No scan finds elapsed-time assertions; state-fence-wait asserts 8 000 + 60 ms, went red in GH-532 and is not in the list, so it stays in the main child.
- **The check is static, and it stops at three roots.** It can flag a file that imports a helper and never spawns in a timed test, and miss a test that spawns through a computed import or through a module outside `tests/**`, `packages/testkit/src/**` and `scripts/build-binary.ts`. The readiness reading counts 195 test files that reach a spawn marker only through product code and 20 only through other scripts; none of this is measured at run time. Its two resolution rules, a `.js`-suffixed specifier and a literal dynamic `import()`, are each one sentence of the check that can be dropped without a red (D-2).
- **The 30 000 ms floor is a judgement, and it leaves two classes of declaration.** On a host that slows work eighteenfold it still ends a test whose quiet duration exceeds about 1.7 s; and because the five files that already declare below the floor are a fixed baseline the check holds as data, the tree keeps declarations below the floor beside new ones at or above it, and a sixth such declaration is a finding, not a new member.
- **A test that waits without spawning keeps the default.** The rule's scope is the ticket's (spawn or build), not slowness.
- **The battery has more states.** A green first child and a red second, a run refused before the final child when a declared path is missing, rows lost if a child truncates the timing file, and TDR-0081's "one battery run" now means two processes.

### Unresolved Questions

- [x] The exclusion flag replaces the bunfig list: does PH-01 restate the three patterns in the runner, is the coupling pinned, and does the contract record the fact? Answered at revision 46 (DEC-01, AC-01, PH-01-S02, PH-01-S03): restated, pinned against rediscovering `node_modules/**` or `tmp/**`, recorded. (this record's probe 4)
- [x] The final child executes in sorted order: do the pages state a declared order only, and is the AC-01 wording "in declared order" read as the declaration's and the arguments'? Answered at revision 46: AC-01 reads "observable declaration order (declaration/argument/flag output order, not Bun's sorted file execution order)", and PH-05 carries it to the four pages. (owner: GH-615 PH-05)
- [x] Is the declared list complete over the tree's elapsed-time assertions, and is a pin owed for "a new elapsed-time assertion joins the declaration"? Answered at revision 46: the list stays the ticket's three, state-fence-wait is a documented residual in the main child (DEC-02, VFACT-15), and a join rule is pinned (PH-01-S03). No scan finds elapsed-time assertions, so the join still depends on an author. (owner: GH-615 PH-01)
- [x] Does the check accept both declaration forms, and does it reach a spawn through an imported helper? Answered at revision 46 (AC-02, API-4, PROOF-02, PROOF-07): both forms, and relative imports under `tests/**` followed transitively. Revision 49 extends the answer: relative imports under `tests/**` and into `packages/testkit/src/**` and `scripts/build-binary.ts`.
- [x] Should a decision-record test pin this record and its index row? Answered at revision 46: no. PROOF-05 pins the four pages, and PH-05 and PH-06 declare this record and its row read-only and pin neither.
- [ ] What does the check itself flag, and does its count agree with the static reads (104 lexical plus 196 or 207 helper-reached under `tests/**`; 386 in reach and 321 without a timeout with the support roots)? Does its base-red set hold the 11 files of the extended read? (owner: GH-615 PH-02's base-red run)
- [x] Which existing sub-floor declarations form the preserved baseline? Answered at revision 49 (DEC-03, API-4, PROOF-08, TC-07): a fixed list of five files held as data in the check, `tests/checks/daemon-bounds.test.ts`, `tests/golden/watchdog-output.test.ts`, `tests/behaviour/watchdog-envelope.test.ts`, `tests/behaviour/dispatch-production-worktree.test.ts` and `tests/behaviour/watchdog-teardown.test.ts`, each by file, declaration and 20 000 ms value, never derived from the tree at run time; the live scan rejects any other sub-floor declaration. This record's second reading recommended that the scan enumerate the baseline from the tree; pre-code reading round 2 (RFIND-07) showed that recommendation empty, and it is withdrawn. Three reads agree that no other test-level declaration sits below the floor. (owner: GH-615 PH-02)
- [ ] Does the check resolve a literal dynamic `import()` as a relative import, or are the three timeout-less files that reach a spawn only through one (`tests/behaviour/closeout-worktree.test.ts`, `tests/behaviour/dispatch-lane-cap.test.ts`, `tests/behaviour/change-write-transaction.test.ts`) named for remediation as `tests/checks/artifact-identity.test.ts` is? The contract's proof text lists dynamic imports among what the scan does not follow, and its own extended read counts a file that depends on that edge. (owner: `@contract-author` with GH-615 PH-02; recommended default: resolve a literal relative specifier in `import()`, because it is a static edge the reads already follow, and keep a computed specifier in `notProven`)
- [ ] Does the owner accept that a test which reaches a spawn only through product code or through another script stays outside the check (195 and 20 test files by the readiness reading's reverse closure; a run-time spawn was neither confirmed nor excluded), so that the ticket's every test that spawns holds for what the scan reaches and is a stated limit for the rest? (owner: the human owner at the GH-615 pull-request review; recommended default: accept for this change and open a follow-up that samples the class at run time)
- [ ] The contract at revision 49 describes this record as it stood at `cef33375e` (VFACT-14, the `measurement-precedent` note, DEC-06 and OQ-01: two closure readings, sub-floor declarations in at least five files) and hands this mirror to this author. This third reading is landed after it. Do those citations name this reading's landing and its three reads at the next contract revision, and does PH-02-S01 carry the two resolution rules of D-2? (owner: `@pm` and `@contract-author`)
- [ ] What do the declared suites measure under sibling-lane load once the section exists, and at what load? (owner: the first loaded-host battery after merge, recorded in pm-notes)
- [ ] Is TC-PARITY-003's 60 000 ms a hang guard sized for a quiet host, to be re-decided on its merits? (owner: the GH-575 family, citing TDR-0096 and this record)
- [ ] Is TC-DAEMON-121's 250 ms cancellation budget a product latency budget to keep, or a load-marginal bound to re-decide? (owner: the owner; GH-394 named it a follow-up candidate)
- [ ] Does #582 bound cross-lane battery concurrency, without which this section's verdicts stay the host's? (owner: #582)
- [ ] What slow-down ratio does a loaded host impose on a process-spawning test, and is 30 000 ms the right floor once it is recorded? (owner: the first retrospective of this record)
- [x] The contract's `measurement-precedence` note cited this record's first reading by line number, and VFACT-14 described that reading's plan. Answered at revision 49: the note cites no line of this record and names its landing commits, and VFACT-14 reads the record as committed. Both describe the second reading, which is the contract-citation item above. (owner: `@pm` and `@contract-author`)

## Implementation Plan

This record is GH-615's companion decision, and its implementation is that change's own delivery (contract revision 49, PH-01 to PH-06). The record is landed before the code it governs.

1. **Done: the record and its index row.** This record at the next free TDR id, with one row and one paragraph in `00-index.md`. An untracked file is staged by the commit primitive only inside a declared scope, so the contract declared this record's path first; the primitive then landed the record in `ab3f07490` and the row and paragraph in `870e29ee0`.
2. **Done: the contract revision, and the correction of this record.** DEC-01, DEC-02, DEC-03 and DEC-05 cite this record, OQ-01 is answered, D-1's five measured mechanics are recorded in VFACT-07, VFACT-14 records this record, and PH-05 and PH-06 declare it and its index row read-only. Pre-code reading round 1 (RFIND-01 to RFIND-05) corrected this record's first reading and round 2 (RFIND-06, RFIND-07) its second; `@pm` landed the second reading through the commit primitive in `cef33375e`, and this third reading is landed the same way on the PM's brief. **Exit:** review finds the decisions cited, the mechanics recorded and this record saying what the contract says.
3. **The serial section (PH-01).** The declaration, the two children, the bunfig patterns restated, the existence seam and its missing-path refusal, the merged report and the pins, including one that fails if the main child rediscovers `node_modules/**` or `tmp/**` and a join rule for a new elapsed-time suite. **Exit:** the behaviour case is green, a missing declared path fails the run by name before the final child spawns, and a real battery lists every file once.
4. **The timeout rule (PH-02).** The check with its four planted controls and its floor rule over a fixed five-file baseline held as check data, following relative imports under `tests/**` and into `packages/testkit/src/**` and `scripts/build-binary.ts`; then the remediation of what its base-red run names across the nine `tests/` directories the phase declares, `tests/checks/artifact-identity.test.ts` named among them and the three support files read-only. **Exit:** zero findings, each control red by name, a sub-floor declaration outside the baseline red by name, and no asserted number or existing declaration changed.
5. **The diagnostics and the pages (PH-04, PH-05, PH-06).** The daemon test's timeout and messages; the projects-performance p95 messages; the four pages stating a two-child battery with a runner-side existence check, a declared order, and the timeout rule with its import reach and floor; the pins and the changeset. **Exit:** the aggregate gate exits 0.

**Rollout guardrails.** The record precedes the code. No asserted number, sleep or declared timeout is edited. `bunfig.toml`, the workflows and the product are untouched. The serial section's claim is stated as the pages can defend it: the battery's own load removed, the host's not.

## Communication Plan

Audiences: developers and lanes running `pnpm check`, authors of a new test that spawns a process or invokes a build, and the GH-575 family and #582 (`governance.informed`). Message: the battery runs its declared wall-clock budget suites in one final serial child and refuses a missing declared path by name; a test that spawns, directly or through an import under the scan's three roots, declares its own timeout or fails a check by name, and a test that reaches a spawn only through product code or another script is outside that check; a failed bound names the measured value, the budget and the timeout; and the declared suites' verdicts stay the host's until #582 and each budget's own decision. Channel: the GH-615 pull request, the four reconciled pages and this record. Timing: at rollout; a new test reads the check's message the first time it forgets.

## Verification Criteria

- **Metric: every spawning test declares a timeout.** Measurement point: the check. Method: the tree scan with its import resolution, its fixed baseline and its four planted controls. Target: zero live findings, each control red by name, each of the 11 files of the extended read declaring a timeout, and no declaration below 30 000 ms outside the five baseline members. Window: PH-02. Owner: GH-615.
- **Metric: the section's shape.** Measurement point: the behaviour case through the injected child runner and existence seam. Method: recorded child invocations and existence outcomes. Target: the main child excludes the declared paths and keeps the bunfig patterns; one final child runs exactly the declared paths with `--max-concurrency=1`; the pre-check runs once; the first non-zero code is the run's; a missing declared path fails the run by name before the final child spawns. Window: PH-01. Owner: GH-615.
- **Metric: the report is whole.** Measurement point: a real battery's timing table. Method: reading the rows. Target: every test file exactly once and no row from `node_modules/**` or `tmp/**`. Window: PH-06's aggregate run. Owner: `@runner`.
- **Metric: nothing stated is widened.** Measurement point: the branch's diff. Method: `git diff` over the suites. Target: no change to 250, 1 000, 500, 4 000, 10, 60 000 or 120 000, and no skip. Window: the pull-request review. Owner: `@reviewer`.
- **Metric: a failed bound says what happened.** Measurement point: the two elapsed-time suites' sources. Method: the doc-conformance case. Target: each failing latency and p95 assertion names the measured value, the budget and the declared timeout, and the parity suite's timeout is unchanged. Window: PH-04 and PH-06. Owner: `@reviewer`.
- **Metric: the split costs no parallelism.** Measurement point: the aggregate's test step on a quiet host. Method: its wall time against the pre-change run at a recorded load. Target: within one process start and run-to-run variance. Window: PH-06. Owner: GH-615.
- **Metric: what the section does under load, stated rather than promised.** Measurement point: one battery with sibling batteries running. Method: a recorded load average and the three suites' printed values. Target: a red, if there is one, names the measured value, the budget and the timeout. Window: the first loaded-host battery after merge. Owner: `@pm`.
- **Metric: the floor's basis.** Measurement point: the same run. Method: the ratio of each declared suite's loaded duration to its quiet one. Target: a recorded ratio that confirms or re-decides 30 000 ms. Window: the first retrospective. Owner: the owner.

## Confidence Rating

**Medium-high, and one notch below what this record's first reading claimed.** The defect is established by eight changes' own records: elapsed-time verdicts and the runner's default crossed on unchanged code, and answered off the tree. The mechanics are established by execution on the pinned runtime: the bunfig key ignored and the command-line flag honoured, files run one at a time, the ignore flag replacing the bunfig list one glob at a time, sorted execution order, the timing file merging across children, a missing named path passing silently beside a matching one, and the daemon test's 15 ms of headroom. One of them was first read too widely: probe 8 ran a missing path alone, and the first reading wrote that a missing declared path is red; the final child's shape has two real paths beside it, and there it is green. The pre-code reading caught that by execution, and the decision's shape changed with it: the runner's own existence check. The second reading was in turn read too narrowly: it fixed the scan's reach at `tests/**` and left a baseline the scan would have derived from the tree it scans; pre-code reading round 2 caught both, and the reach and the baseline changed with them. What is argued and not demonstrated is the remedy's reach: the serial section's gain rests on Bun's sequential execution and on what a fresh process is reasoned to buy, with no before-and-after loaded run; the cross-lane term is out of reach by design; the size of the edit set is read three ways (about 300 files under `tests/**`, about 320 with the support roots), the check has not counted, and whether the tests outside its three roots spawn at run time is not established; and the slow-down ratio and the 30 000 ms floor are unmeasured. AI-generated confidence is not evidence; the probes and the notes are.

## References

- [GH-615 contract](../changes/2026-12/2026-12-19--GH-615--gate-battery-wall-clock-budgets/chg-GH-615-contract.yaml) at revision 49 (`6dbe24ea5`): DEC-01 to DEC-06 (DEC-01, DEC-02, DEC-03 and DEC-05 cite this record), OQ-01 to OQ-03 (OQ-01 answered), AC-01 to AC-06, NG-01 to NG-05, VFACT-01 to VFACT-15, PROOF-01 to PROOF-08, TC-01 to TC-07, PH-01 to PH-06.
- GH-615 pre-code reading round 1 (2026-12-20): `readiness-review/readiness-iter-1.md` and `readiness-review/readiness-iter-1-findings.yaml` under the change folder, RFIND-01 to RFIND-05, declared for commit by PH-06.
- GH-615 pre-code reading round 2 (2026-12-20): `readiness-review/readiness-iter-2.md` and `readiness-review/readiness-iter-2-findings.yaml` under the change folder, RFIND-06 and RFIND-07, committed in `eeae884ff` and declared read-only.
- The support roots the scan enters and the routes across them: `packages/testkit/src/commit/git-repo.ts:78`; `packages/testkit/src/commit/index.ts:13`; `scripts/build-binary.ts:80,127`; `tests/fixtures/commit/harness.ts:52,254-257`; `tests/fixtures/contract/policy/harness.ts:24`; `tsconfig.base.json:12`. The spawning tests round 2 reproduced there: `tests/behaviour/git-adapter-committed-blob.test.ts:13-25`; `tests/behaviour/lint-change.test.ts:1286-1291,2704-2705`; `tests/checks/artifact-identity.test.ts:59-60,117-124,145-177`. The five files of the fixed baseline: `tests/checks/daemon-bounds.test.ts:102`; `tests/golden/watchdog-output.test.ts:167`; `tests/behaviour/watchdog-envelope.test.ts:154,179`; `tests/behaviour/dispatch-production-worktree.test.ts:650,1493,1537`; `tests/behaviour/watchdog-teardown.test.ts:107,127,149,186,202,255,268,281`.
- [GH-615 pm-notes](../changes/2026-12/2026-12-19--GH-615--gate-battery-wall-clock-budgets/chg-GH-615-pm-notes.yaml): the intake of 2026-12-19 (`:19`) and the contract note that accepts OQ-01's default (`:22`).
- The eight gate runs whose notes carry the trigger: [GH-346](../changes/2026-11/2026-11-18--GH-346--installable-versioned-binary/chg-GH-346-pm-notes.yaml) `:416-419,432-434`; [GH-350](../changes/2026-11/2026-11-19--GH-350--provider-policy/chg-GH-350-pm-notes.yaml) `:727-730`; [GH-394](../changes/2026-11/2026-11-23--GH-394--credential-owner-strategies/chg-GH-394-pm-notes.yaml) `:826-829,842-846,854-855`; [GH-424](../changes/2026-11/2026-11-30--GH-424--gate-battery-durations/chg-GH-424-pm-notes.yaml) `:372-375`; [GH-438](../changes/2026-12/2026-12-15--GH-438--verification-evidence/chg-GH-438-pm-notes.yaml) `:136`; [GH-532](../changes/2026-12/2026-12-15--GH-532--lifecycle-aware-soft-context-compaction/chg-GH-532-pm-notes.yaml) `:70,73`; [GH-568](../changes/2026-12/2026-12-16--GH-568--held-landing-budget-and-ci-waiver/chg-GH-568-pm-notes.yaml) `:88`; [GH-571](../changes/2026-12/2026-12-16--GH-571--fresh-lane-provisioning-build-bound/chg-GH-571-pm-notes.yaml) `:70,79,82`.
- `scripts/gate/battery-durations.ts:29,482,617-629`, `bunfig.toml:1-11` and `package.json:14,27`: the delivered runner, the delivered bunfig file and the test step.
- The three suites and the one outside the list: `tests/behaviour/daemon-foreground-stop-latency.test.ts:2-9,83-132`; `tests/behaviour/projects-performance.test.ts:54,93-94,104,147,202,230`; `tests/conformance/dispatch/dispatch-parity-battery.test.ts:142-146,285`; `tests/behaviour/state-fence-wait.test.ts:353,376`.
- [feature-quality-gates-and-pr.md](../spec/features/feature-quality-gates-and-pr.md) `:68,184`, [testing-strategy.md](../../.ai/rules/testing-strategy.md) `:58-63` and [feature-verify-gates.md](../spec/features/feature-verify-gates.md) `:653`: the single-child statements and the test-config owner gate.
- [TDR-0081](TDR-0081-gate-battery-duration-and-affected-selection.md): the battery, C-4's no-second-execution rule and D2's one timing file.
- [TDR-0096](TDR-0096-load-robust-performance-gates.md): the pure-fold rule, its scope limit (D-2.6) and the family it leaves unconverted (D-4).
- This author's probes (2026-12-20, Bun 1.4.4, 16 CPUs, one-minute load average 5.3 to 8.1, run in the worktree's ignored `tmp/tmpdir` and removed after; no tracked file written). *Probe 1:* with `[test] timeout = 100` a 300 ms test passed, and `--timeout=100` ended it at 100 ms. *Probe 2:* three files each sleeping 300 ms ran in 905 ms with and without `--max-concurrency=1`. *Probe 3:* three `test.concurrent` 300 ms tests in one file ran in 309 to 311 ms by default and 910 to 911 ms with the flag; a control of three sequential 300 ms tests took 911 ms and an empty file 9 ms. *Probe 4:* with `pathIgnorePatterns = ["cfgign/**"]` in bunfig, `--path-ignore-patterns='**/b.test.ts'` excluded `b` and ran the bunfig-excluded `c`; adding `--path-ignore-patterns='cfgign/**'` excluded `c` again. *Probe 5:* a repeated flag and `**/{b,d}.test.ts` each excluded two files; `'**/b.test.ts,**/d.test.ts'` and a space-separated list excluded none. *Probe 6:* two children with `--timings=t.json --update-timings` over disjoint files left both rows in one file, and a red child added its row. *Probe 7:* the delivered TC-DAEMON-121 (cancellation 232.64 to 234.86 ms, stop 232.66 to 234.99 ms) and the parity suite (11 pass, 6.12 s). *Probe 8:* `bun test z.test.ts x.test.ts y.test.ts` ran `x`, `y`, `z`, with and without the flag; a command whose only named path matched no file exited 1. *Probe 9:* with `x.test.ts` and `y.test.ts` present, `bun test x.test.ts y.test.ts nope/missing.test.ts` exited 0 after two files, as did the `./` form, the missing path in first position and the same command under `--max-concurrency=1`; `bun test nope/missing.test.ts` alone exited 1.
