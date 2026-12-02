---
id: TDR-0081
decision_type: tdr
status: Proposed
created: 2026-11-30
decision_date: null
last_updated: 2026-11-30
summary: "GH-424 settles four arms of one repository-internal gate change. D1 SURFACE: the tooling is repository automation under `scripts/` with `package.json` entry points and the testing rule, not a product CLI family, so the product contract, its schemas, its conformance inventory, and its prompt-required help pages are unchanged. D2 DURATION CAPTURE: per-file durations come from one battery run with Bun's own timing file (`--timings=<scratch path> --update-timings`), and a renderer turns the file into the table with the ten slowest files in minutes and the target column; the JSON shape (`version`, `files` mapping test path to integer milliseconds) is the binding contract, a shape drift is a fail-loud refusal and never an empty table, and the run keeps the pass/fail verdict and exit code. D3 AFFECTED SELECTION: the lane's pre-start declaration is a git diff against the base read through a declared path-prefix-to-suite map mirroring `.ai/rules/testing-strategy.md`; execution selects with `bun test --changed=<base>` and then runs any declared test file it did not run, because `--changed` selects by git plus Bun's import graph and a changed data file selects no suite at exit 0; an unplaceable path, an absent map, or an unresolvable base runs the whole battery and prints the reason. D4 TARGET: one declared per-file budget feeds a report-only target column with over-budget files visible and never blocking, and the lane chooses the files it targets from the measured list. The run adds no dependency, no XML parser, no second test execution, and no hard duration failure."
owners: ["Juliusz Ćwiąkalski"]
service: "the repository gate battery: the `pnpm check` chain, its Bun test step, and the repository testing rule"
decision_scope: repo
review_date: null
business_impact: "The repository's measured 1 707 s gate becomes attributable: the lane reads which test files carry the 27.8 minutes and targets them, while the product's shipped surface, cost, and support burden stay unchanged."
customer_impact: "A developer or lane gets one printed table of per-file durations, with the ten slowest named in minutes and a target column, and names the test files a change affects before running anything."
classification:
  domains: [build-tooling, testing, developer-experience, gate-integrity, operations]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: medium
  urgency: medium
  uncertainty: medium
  blast_radius: local
  recurrence: recurring
governance:
  driver: "@pm (the GH-424 delivery session: the scope decision and the four leading recommendations are recorded in the change's pm-notes on 2026-11-30)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-424 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@decision-advisor (this record, drafted from the measured engine behaviour and the PM's four leading recommendations)"
    - "@spec-writer (the change specification that renders these four arms into acceptance criteria)"
    - "@test-plan-writer (coverage for the declaration, the union selector, and the fail-open arms)"
    - "@plan-writer (the delivery phases that place the renderer, the declaration command, and the map)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-424 pull-request review)"
  performers:
    - "@coder (the package entry points, the renderer, the declaration command, the declared map, and the rule update)"
  informed:
    - "Developers and lanes running `pnpm check` in this repository"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, critic, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A product gate, or `verify gates`, is asked to run this repository's test suite. The merge battery evaluates evidence and runs no suite; that split is this record's surface decision."
  - "A hard over-budget gate failure is proposed. D4 is report-only; a budget that fails the gate re-decides the verdict requirement (C-4) and the ticket's `decided in the lane` clause."
  - "The declared map is proposed to be replaced by a dependency-graph selector. A static graph cannot place a suite that reads a data file at runtime, and that arm failed the fail-open gate."
  - "Bun's timing file is proposed to be replaced by JUnit XML or by per-file re-runs. The chosen arm is one run and one file shape; either replacement re-opens D2."
  - "Bun's timing file shape changes (`version`, `files`, or the value unit). The renderer refuses an unknown shape; a shape change is a deliberate re-decision, not a silent parse."
  - "A selective run is proposed as the pull-request gate. The full battery at the gate is the settled arm; a selective gate re-opens C-5."
links:
  related_changes: ["GH-424"]
  supersedes: []
  superseded_by: []
  spec: []
  contracts: []
  decisions: ["ADR-0003", "TDR-0072"]
---

# TDR-0081: A Per-File Duration Report, a Declared Affected-File Selection, and a Report-Only Target

## Context

The repository's aggregate gate is `package.json` `check`: lint, format check, typecheck, `test`, boundaries, and the invariant checks. On a developer host the chain measured 1 707 s, and 27.8 minutes of that is the test step, which is `pnpm test` (`pretest` builds, then `bun test`). The chain prints one total duration. A lane therefore knows that the gate is slow and cannot see which test files carry the time, cannot run only the suites its change affects while it iterates, and has no target to work against.

The ticket requires three behaviours: report per-file durations instead of one total; a lane runs the tests its change affects while it iterates and the whole battery once at the gate; the slowest files are named with a target decided in the lane from the measured list. Its two acceptance criteria are the measurable form of the first two.

The engine the repository pins, Bun 1.4.4, provides the two mechanisms this change needs. `bun test --timings=<path> --update-timings` writes measured per-file durations as JSON, and `bun test --changed=<ref>` selects test files from git plus Bun's import graph. Both were measured for this record (see Evidence). The product's merge battery, `verify gates`, is a different surface: its shipped five built-in gates are `lifecycle-finalization`, `ci-green`, `push-parity`, `owner-gate`, and `squash-preflight`, each an evidence evaluation, and no gate executes a test suite.

A decision record is needed because the four arms set precedent for how this repository measures and shortens its own gate, and because two of them choose between mechanisms that look interchangeable and are not.

## Problem Framing (Clarified)

- The gate's cost is unattributed. One total number cannot say which files to work on, so the 28 minutes cannot be reduced deliberately.
- The gate is the only test execution a lane has: it runs everything, once, at the end. There is no declared, narrow iteration run that a lane can trust.
- The ticket's `target` is a judgement made in the lane from the measured list. It is not a threshold the battery enforces, and turning it into one would change the gate's verdict.
- The ticket measures the repository's own `pnpm check` chain on a developer host. The product's `verify gates` evaluates merge evidence over a declared battery and runs no test suite, so the ticket's object is repository automation and not a product contract.
- The two engine mechanisms are not equivalent to their names. `--timings` yields exact per-file numbers, but the file is merged across runs, not replaced. `--changed` selects by import graph, so a suite that reads a data file at runtime is invisible to it and a valid baseline can select zero tests at exit 0. Both behaviours were measured, and both shape the decision.

## Constraints (Hard Requirements)

### C-1: One battery run reports per-file durations

- **Statement:** A single `pnpm check` run produces a per-file duration table, not only a total.
- **Source:** AC (GH-424 acceptance criterion 1).
- **Verification:** demonstration (the run's printed table) and test (the renderer's fixtures).
- **Negotiable:** no.

### C-2: A lane declares the test files its change affects before it starts

- **Statement:** Before any test executes, a lane can name the test files its change affects, derived from the change's changed paths.
- **Source:** AC (GH-424 acceptance criterion 2).
- **Verification:** demonstration (the declaration command's output on a real change) and test.
- **Negotiable:** no.

### C-3: The table names the ten slowest files with minutes and a declared target

- **Statement:** The table names the ten slowest test files with their minutes and carries a target column drawn from one declared per-file budget.
- **Source:** AC (GH-424 required behaviour 3).
- **Verification:** demonstration and test.
- **Negotiable:** no.

### C-4: The measurement never changes the run's verdict

- **Statement:** The report rides the same test execution: it adds no second test execution to the battery, and a duration value never fails `pnpm check`. A green test run stays green and a red one stays red, with the same exit code.
- **Source:** internal standard (gate integrity).
- **Verification:** test (aggregate exit semantics on a green and a red fixture).
- **Negotiable:** no.

### C-5: Selective running never narrows the gate silently

- **Statement:** Any changed path the selection cannot place, any absent or unparseable declaration map, and any base reference the repository cannot resolve run the whole battery and print the reason. A selective run that executes nothing is reported as nothing, never as a pass.
- **Source:** internal standard (gate integrity).
- **Verification:** test (each fail-open arm) and code review.
- **Negotiable:** no.

### C-6: The product contract surface stays unchanged

- **Statement:** The change adds no prompt-required command, no CLI reference page, no contract or schema, no conformance inventory entry, and no installer registration.
- **Source:** prior decision (the GH-424 scope decision of 2026-11-30) and AC (both acceptance criteria are operational).
- **Verification:** `pnpm check:prompt`, `pnpm check:help`, and `pnpm check:exports-parity` stay green; code review confirms no package, contract, or installer file changes.
- **Negotiable:** no.

### C-7: Local reads only

- **Statement:** The tooling reads the local timing file, the local changed-path list, and local data files. It performs no network read, spawns no owner CLI binary, and reads no credential.
- **Source:** internal standard (hermetic tooling).
- **Verification:** code review and test.
- **Negotiable:** no.

Table-stakes, acknowledged once: `pnpm check` remains the single aggregate entry point, the five named checks keep their names and order, no alternate aggregate name is added, and lint, format, typecheck, and boundary behaviour are untouched.

## Decision Drivers

**Technical drivers (ranked):**

1. **Honest measurement of the ticket's object.** The numbers must describe the `pnpm check` chain on a developer host, from the same execution that decides pass or fail.
2. **Gate integrity.** The selective path must fail toward more testing, never less, and the failure must be visible.
3. **Single source of truth.** The affected mapping mirrors the mapping `.ai/rules/testing-strategy.md` already states; one declared data file, not a second rule.
4. **Measured evidence, not a performance contract.** Per-file durations vary run to run; the table states what one run measured.

**Operational drivers:**

5. **No added wall time.** The gate's 28 minutes are the problem. A second full run, or a per-file sweep, spends the resource the change exists to save.
6. **Low cognitive load for one developer and AI lanes.** One command to declare, one command to iterate, one table to read, no new vocabulary beyond `affected`, `duration`, and `target`.

**Business drivers:**

7. **Stable product surface.** The product contract, its conformance inventory, and its help pages stay as delivered, so the change carries no product documentation, schema, or support cost.

## Decision Rights (DACI)

Driver and author: the GH-424 delivery session, whose pm-notes record the scope decision and the four leading recommendations. Decider: the human owner at pull-request review; this R2 record stays `Proposed` until that review. Contributors: the specification, test-plan, and plan authors. Reviewers: `@reviewer` and the human owner. Performers: `@coder`. Informed: developers and lanes running `pnpm check` in this repository.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| Bun is pinned at 1.4.4 and `bun test --help` on that version lists `--timings=<val>`, `--update-timings`, `--changed=<val>`, `--reporter=junit`, and `--reporter-outfile` | FACT | `.bun-version`, `package.json` `engines.bun`, `@types/bun`, local `bun test --help` observed 2026-11-30 | A missing flag removes the chosen mechanism and re-opens D2 or D3 | High |
| One run with `--timings=t.json --update-timings` writes `{"version":1,"files":{"<path>":<integer ms>}}` | FACT | Scratch git repository under `tmp/tmpdir`, observed 2026-11-30 | The renderer's input contract is wrong | High |
| `--update-timings` merges with the file it reads: an entry for a file not run in this invocation survives | FACT | Same probe: a seeded `tests/ghost.test.ts` entry remained after a run that did not execute it | A stale table if the file is not truncated before the run | High |
| A failing test run still writes the timing file | FACT | Same probe: a failing file was recorded and the file was written | No table for a red battery | High |
| `--changed=<base>` selects by git plus Bun's import graph; a changed data file read at runtime selected no test file and exited 0; an unmodified tree ran 0 tests at exit 0; a bad revision exited 1 with `error: --changed: fatal: bad revision` | FACT | Same probe, observed 2026-11-30 | `--changed` alone would silently narrow the gate | High |
| Positional file filters do not union with `--changed`: with no affected test, passing a file explicitly still ran 0 tests | FACT | Same probe, observed 2026-11-30 | The union must be two invocation steps | High |
| `--reporter=junit` emits one `<testsuite>` per file with `time` and a `<testcase time>` per test | FACT | Same probe, observed 2026-11-30 | The JUnit arm is viable but not chosen | High |
| `package.json` `check` chains fourteen steps; `test` is `bun test` with `pretest: pnpm build`; the chain measured 1 707 s with 27.8 minutes in `test` | FACT | `package.json`; GH-424 pm-notes (2026-11-30) | The measured object and cost baseline are wrong | High |
| `.ai/rules/testing-strategy.md` already declares the module-to-test mapping and the narrow-first convention | FACT | `.ai/rules/testing-strategy.md` §Module-to-test mapping and §Conventions | The map would restate rather than mirror a documented rule | High |
| The shipped `verify gates` battery's five built-ins are evidence gates and none executes a test suite | FACT | `doc/spec/features/feature-verify-gates.md` §Overview | The product would be the ticket's object and D1 would reverse | High |
| `tmp/` is git-ignored, `tests/preload.ts` creates `tmp/tmpdir`, and `bunfig.toml` ignores `tmp/**` | FACT | `.gitignore`, `tests/preload.ts`, `bunfig.toml` | The scratch path is untracked or discovered as a suite | High |
| `scripts/checks/script-surface.ts` pins the five named checks and rejects alternate aggregate names; new script names are permitted | FACT | `scripts/checks/script-surface.ts` | A new entry point could fail the invariant check | High |
| `scripts/build-binary.ts` is a Bun TypeScript program at the `scripts/` root referenced by a `package.json` entry | FACT | `package.json`, `scripts/` listing | The home for a repository TypeScript tool is unpaved | High |
| The 27.8 minutes cover the whole `pnpm test` step including its `pretest` build, while a timing run measures the test process | ASSUMPTION | Ticket measurement and the `pretest` hook | The table and the ticket's figure are not exactly comparable | Medium |
| Per-file durations vary run to run with machine load and are rounded to integer milliseconds | ASSUMPTION | The observed integer-millisecond values; timing variance is inherent | A reader treats the table as a performance contract | High |
| The declared map covers every changed path this repository's lanes touch | ASSUMPTION | The documented module-to-test mapping | An unplaceable path falls open to the whole battery, which is the safe direction | Medium |
| The initial ten slowest files and the concrete per-file budget value | TO-CONFIRM | A full battery run on the developer host, which this record does not perform | The first target is unfounded | Low |

## Mental Models & Techniques Used

First principles: what the tool must prove is which files carry the time, from the run that decides the verdict. Inversion: how could the gate silently narrow, and what makes that impossible. Opportunity cost: a second full run or a per-file sweep spends the 28 minutes the change exists to save. Second-order thinking: a declared map is a maintained file whose gaps fall open, while a graph selector's gaps are silent. KISS and cognitive load: one declaration command, one iteration command, one table. Measured evidence over assumption: every engine behaviour this record relies on was run before it was written.

## Alternatives Considered

The decision is one combination: D1-ALT-1, D2-ALT-1, D3-ALT-1, and D4-ALT-1. Each arm is screened in isolation against the constraints that bear on it; constraints outside an arm's reach are marked not applicable rather than scored.

### Decision 1: Surface

| | C-1 | C-2 | C-3 | C-6 | C-7 |
|---|---|---|---|---|---|
| D1-ALT-0 do nothing | ❌ | ❌ | ❌ | ✅ | ✅ |
| D1-ALT-1 repository tooling under `scripts/` | ✅ | ✅ | ✅ | ✅ | ✅ |
| D1-ALT-2 product CLI family `gates` | ✅ | ✅ | ✅ | ❌ | ✅ |
| D1-ALT-3 add a duration mode to `verify gates` | ✅ | ✅ | ✅ | ❌ | ✅ |

- **D1-ALT-0: Do nothing.** *Eligibility: not eligible (fails C-1, C-2, C-3).* The gate keeps one total and lanes keep running everything. Rejected.
- **D1-ALT-1: Repository-internal tooling under `scripts/`, with `package.json` entry points and the testing rule.** *Eligible.* The ticket measures the repository chain, the acceptance criteria are operational, and `scripts/` already hosts the repository's Bun TypeScript automation. Chosen.
- **D1-ALT-2: A new product CLI family, for example `gates ...`, with contracts, schemas, and a conformance inventory entry.** *Not eligible (fails C-6).* It is technically able to meet C-1 to C-3, and its rejection is scope, not quality: it would add a prompt-required family, a reference page, contract types, a schema, a conformance entry, and installer surface for a ticket whose object is one repository's check chain.
- **D1-ALT-3: Extend the product's `verify gates` with a duration mode.** *Not eligible (fails C-6).* The surface evaluates merge evidence over a declared battery and runs no test suite; making it run this repository's tests would contradict its delivered contract for a repository-local need.

### Decision 2: Duration capture

| | C-1 | C-3 | C-4 | C-7 |
|---|---|---|---|---|
| D2-ALT-0 keep the total only | ❌ | ❌ | ✅ | ✅ |
| D2-ALT-1 one run, Bun timing file, renderer | ✅ | ✅ | ✅ | ✅ |
| D2-ALT-2 JUnit XML from one run | ✅ | ✅ | ✅ | ✅ |
| D2-ALT-3 re-run each test file separately | ❌ | ✅ | ❌ | ✅ |

- **D2-ALT-0: Keep the total only.** *Not eligible (fails C-1, C-3).* Rejected.
- **D2-ALT-1: One battery run with `--timings=<scratch path> --update-timings`, then a renderer.** *Eligible.* Bun writes exactly the per-file durations, in one run, with no new dependency and no parser. Chosen.
- **D2-ALT-2: One battery run with `--reporter=junit --reporter-outfile`, then parse the XML.** *Eligible.* It also preserves the verdict (C-4) and meets C-1 and C-3, and the probe confirms per-suite `time`. It is ranked below ALT-1 because it needs an XML parser or a hand-rolled parse, duplicates a second output format the repository does not otherwise consume, and states the file's time through a test-reporting format rather than Bun's own timing record. Rejected on drivers, not on eligibility.
- **D2-ALT-3: Re-run each test file separately to time it.** *Not eligible (fails C-1 and C-4).* A sweep multiplies the 28 minutes, adds many test executions to the gate, and measures isolated runs rather than the battery's run. Rejected.

### Decision 3: Affected selection

| | C-2 | C-5 |
|---|---|---|
| D3-ALT-0 no selection | ❌ | ✅ |
| D3-ALT-1 git diff plus declared map, `--changed` execution, run the declared remainder | ✅ | ✅ |
| D3-ALT-2 declared map only, declaration and execution | ✅ | ✅ |
| D3-ALT-3 dependency-graph selector | ✅ | ❌ |
| D3-ALT-4 `--changed` alone | ❌ | ❌ |

- **D3-ALT-0: No selection.** *Not eligible (fails C-2).* Rejected.
- **D3-ALT-1: A git diff against the base read through a declared path-prefix-to-suite map for the declaration, `bun test --changed=<base>` for execution, and the declared remainder run explicitly.** *Eligible.* Chosen; the arms are stated in D3.
- **D3-ALT-2: The declared map for both the declaration and the execution, with no `--changed`.** *Eligible.* It is simpler and deterministic, and it is the runner-up. It is ranked below ALT-1 because a map is a maintained file: a suite the map fails to place is never discovered by a map-only run, while `--changed` discovers any import-reachable suite the map missed. The union keeps both signals.
- **D3-ALT-3: A dependency-graph selector built from the boundary graph.** *Not eligible (fails C-5).* A static import graph cannot place a suite that reads a data file at runtime, and this repository's suites read committed documents, manifests, and fixtures. The gap is silent, which is the failure C-5 forbids.
- **D3-ALT-4: `--changed` alone, with no declared map.** *Not eligible (fails C-2 and C-5).* Bun cannot list the affected set without executing, so the pre-start declaration has no source; and a changed data file selects no suite at exit 0, which is the silent narrowing C-5 forbids.

### Decision 4: Target

| | C-3 | C-4 |
|---|---|---|
| D4-ALT-0 durations with no target | ❌ | ✅ |
| D4-ALT-1 declared per-file budget, report-only | ✅ | ✅ |
| D4-ALT-2 hard over-budget failure | ✅ | ❌ |

- **D4-ALT-0: Durations with no target column.** *Not eligible (fails C-3).* Rejected.
- **D4-ALT-1: One declared per-file budget in the report's data, a target column, and an over-budget mark that never blocks.** *Eligible.* Chosen.
- **D4-ALT-2: A hard over-budget failure.** *Not eligible (fails C-4).* A duration would change a green gate's verdict, and the ticket places the target in the lane rather than in the battery.

## Decision

### D1: Repository-internal tooling, and the product surface is unchanged

The deliverable is repository automation under `scripts/`, reached through `package.json` entry points, with the affected-selection rule stated in `.ai/rules/testing-strategy.md`. The choice follows the ticket's object: an operational measurement of this repository's `pnpm check` chain on a developer host. The product's `verify gates` evaluates merge evidence and runs no test suite, so it is neither the measured object nor the place to add one.

Consequence: the product contract, its types and schemas, its conformance inventory, its prompt-required command inventory, its reference pages, and the installer surface are unchanged. `verify gates` and CI remain the authority for merge evidence.

### D2: One battery run, Bun's timing file, and a renderer with a binding input contract

Per-file durations come from one battery run invoked with `--timings=<scratch path>` and `--update-timings`; the scratch path is under the repository's ignored `tmp/tmpdir` scratch root. A renderer reads that file and prints the table: every test file's minutes, the ten slowest named, and the target column of D4. The battery's own run keeps its pass/fail verdict and exit code, and no second test execution is added.

The renderer's input contract is Bun's timing file: an object with `version` (observed `1`) and `files`, a map from the test file's repository-relative path to an integer millisecond duration. The shape is binding. An absent file, an unparseable file, an unknown `version`, or a `files` entry that is not a non-negative integer is a fail-loud refusal that names the observed shape; the renderer never prints an empty or partial table over a broken input.

Three measured behaviours shape the arm. The timing file is merged across runs, so the battery truncates it before the run; otherwise a stale entry for a file not run in this invocation would appear in the table. A red test step still writes the file, so the table exists for a failing battery and is rendered by invoking the renderer directly, because `pnpm check` stops at the failed step. Durations are Bun's measured per-file wall times with run-to-run variance, rounded to integer milliseconds; the table is measured evidence from one run, never a performance contract.

### D3: The declaration is a declared map over the change's paths; execution is `--changed` plus the declared remainder

**Declaration.** One declared path-prefix-to-suite map, held as data beside the testing rule, mirrors the module-to-test mapping `.ai/rules/testing-strategy.md` already states. A small command reads the changed source paths from `git diff --name-only <base>...` plus the working tree, maps each path, and prints the changed source paths, the test files they affect, and every path it could not place. It executes no test. That print is the lane's pre-start declaration, and it is the answer to acceptance criterion 2.

**Execution.** The iteration run selects with `bun test --changed=<base ref>` and then runs any declared test file that `--changed` did not run. The union is required, not preferred: `--changed` selects by git plus Bun's import graph, so a changed data file that a suite reads at runtime selects no test file and exits 0, and positional file filters do not union with `--changed`, so one invocation cannot express the union. The full `pnpm check` remains the gate, once, at the end.

**Safety valve.** Any path the map cannot place, an absent or unparseable map, or a base reference git cannot resolve runs the whole battery and prints the reason. The declaration states when a change places no test file, which is the expected outcome for a documentation-only change, instead of implying that a test run is pending.

Consequences: the map is a maintained data file, and a change that touches an unmapped path runs the whole battery. The declaration and the executed set are both printed, so a file declared as affected but not executed is visible rather than silent. Bun's graph selection finds import-reachable suites the map missed; the map is the authority for data-reading suites the graph cannot see.

### D4: A declared per-file budget, a report-only target column, and no hard failure

The report carries one declared per-file budget in its data and a target column that shows it, with a file over the budget marked over-budget and every over-budget file visible in the table. The lane reads the measured list and chooses which slow files to target; the target is a lane judgement, not a battery threshold. This change adds no hard over-budget failure to `pnpm check`.

Consequences: over-budget files are visible and not blocking; a later change that wants a duration gate re-decides C-4 and this arm.

### Constraint Compliance Attestation

The chosen combination satisfies C-1 through C-7. C-1 and C-3: one run writes the timing file and the renderer prints the per-file table with the ten slowest names, minutes, and the target column. C-2: the declaration command prints the affected test files before execution. C-4: the report rides the same test execution, adds no second execution, and fails nothing on duration; the battery's verdict and exit code are untouched. C-5: an unplaceable path, an absent map, or an unresolvable base runs the whole battery with the reason printed, and a selective run never reports an empty run as a pass. C-6: no product command, reference page, contract, schema, conformance entry, or installer registration is added, and the prompt, help, and exports-parity checks stay green. C-7: the tooling reads the local timing file, the local diff, and local data files only. No constraint is violated, so no accepted-risk exception is recorded.

## Trade-offs & Consequences

### Positive Outcomes

- The gate's 28 minutes become attributable to named files, so work can target the slowest suites with evidence.
- A lane declares its affected set before running anything, and its iteration run is narrow and cheap.
- The mechanism set costs no dependency and no parser: Bun writes the timings, the renderer reads them, and the test run is the one the gate already performs.
- The product contract and its inventory stay as delivered, so the change carries no product documentation, schema, or support cost.

### Negative Outcomes

- The affected map is a maintained data file. Its gaps are safe (they fall open), but its maintenance is real work at every new suite.
- The declaration and Bun's graph can disagree. The map names a data-reading suite that `--changed` cannot select; the union runs it, and both sets are printed, so the disagreement is visible rather than silent, at the cost of one extra narrow invocation.
- The timing file is merged across runs, so the battery must truncate it; a missed truncation produces a stale row.
- A red battery produces its table only through a direct renderer invocation, because the aggregate stops at the failed step.
- Durations are rounded, machine-dependent, and vary run to run; a reader who treats them as a contract will be misled.

### Unresolved Questions

- [ ] The concrete per-file budget value and the first ten slowest files come from a full battery run on the developer host; this record names neither. Recommended default: the specification sets the budget once from the first measured table, at the median or slightly above, and records the number in the report's data. (owner: the GH-424 specification)
- [ ] The home and format of the declared map are not fixed here. Recommended default: a YAML data file beside the rule that states the same mapping, with one prefix-to-suite entry per documented module area, so the rule and the data can be reviewed together. (owner: the GH-424 plan)
- [ ] The scratch file name and lifetime are not fixed here. Recommended default: one fixed name under `tmp/tmpdir`, truncated at the start of each battery run, never committed. (owner: the GH-424 plan)

## Implementation Plan

The change specification renders the four arms into acceptance criteria and a budget value; the test plan covers the declaration, the union selector, the fail-open arms, the renderer's shape refusals, and the aggregate's unchanged exit semantics; the plan places the package entry points, the renderer, the declaration command, the declared map, and the rule update. The battery gains one rendering step after its test step and no change to the five named checks or their order. The work lands through this change's branch and the repository's normal review.

## Communication Plan

Audience: developers and lanes running `pnpm check` in this repository. Message: the battery prints a per-file duration table with the ten slowest files and a target column, and a lane declares its affected test files before iterating while the whole battery stays the gate. Channel: the change pull request and `.ai/rules/testing-strategy.md`. Timing: at rollout.

## Verification Criteria

- **AC-1:** one `pnpm check` run writes the timing file and prints the per-file table naming the ten slowest files with their minutes and the target column.
- **AC-2:** the declaration command prints the changed source paths and the affected test files before any test executes, on a real change to this repository.
- **Data-reading suite:** a change to a data file with no import edge has its mapped suite named in the declaration and executed in the union run.
- **Fail-open arms:** an unplaceable path, an absent map, an unparseable map, and an unresolvable base each run the whole battery and print the reason; none of them reports a pass with zero tests.
- **Shape refusal:** an absent, unparseable, unknown-version, or non-integer timing file is refused by name; no empty table is printed.
- **Verdict preservation:** the aggregate's exit code and pass/fail outcome match the current behaviour on a green fixture and on a red fixture; a duration over the budget prints a mark and exits as before.
- **Surface:** `pnpm check:prompt`, `pnpm check:help`, and `pnpm check:exports-parity` are green and no package, contract, schema, conformance, or installer file changes; the script-surface invariant stays green with no alternate aggregate.
- **Scratch hygiene:** the timing file lives under the ignored scratch root and is never committed.

## Confidence Rating

Medium-high. Every engine behaviour the record depends on was measured on the pinned version before the record was written, and the surface decision rests on the ticket's object and the delivered `verify gates` contract. The residual uncertainty is the map's completeness, the budget value, and run-to-run timing variance, each named with a recommended default and a revisit trigger.

## References

- GH-424 pm-notes (`doc/changes/2026-11/2026-11-30--GH-424--gate-battery-durations/chg-GH-424-pm-notes.yaml`): the scope decision, the measurement, and the four leading recommendations.
- `.ai/rules/testing-strategy.md`: the gate battery, the module-to-test mapping, and the narrow-first convention.
- `package.json`: the `check` chain, `test`, and `pretest`.
- `doc/spec/features/feature-verify-gates.md`: the merge battery that evaluates evidence and runs no test suite.
- `bunfig.toml` and `tests/preload.ts`: the scratch root and the discovery exclusions.
- `scripts/checks/script-surface.ts`: the named-check and aggregate invariants.
- ADR-0003 (the monorepo layout that hosts `scripts/`) and TDR-0072 (required-check authority and gate membership).
