---
id: TDR-0087
decision_type: tdr
status: Proposed
created: 2026-12-05
decision_date: null
last_updated: 2026-12-05
summary: "GH-375 (M4-S17): `provider migrate legacy` isolates each legacy source instead of refusing the whole run on the first unsupported construct, by scoped supersession of TDR-0061 C-3 and its restatements; every other clause of TDR-0061 stands, including D3's by-name `unmapped` disclosure, which the total refusal preserves. Each selected source is read and parsed on its own: a source that is absent by name, unreadable, over a declared cap, or outside the assignment-only grammar is recorded as skipped with a closed reason and its location, and the other sources still map. The verdict is three-way: a clean run (at least one source admitted, none skipped, at least one name mapped) exits 0; a partial run (at least one admitted and at least one skipped) returns the validated proposal and a report naming every mapped and every skipped source as a data-bearing success envelope whose exit class is `user-validation` (exit 1) through the delivered data-dependent `exitProjection`, never a new exit literal; a run with a non-empty selected set and no mappable name, whether no source is admitted, every admitted source's names are all `unmapped`, or every named `--file` target is absent, refuses the whole run as `provider.migrate.refused` with one new closed reason, `no-mappable-source`, naming every skipped source and, when sources were admitted, every admitted source and every unmapped name (names only, never a value, none truncated), and writes nothing; `no-source` fires whole-run only for an empty selected set. `--file <name>` is repeatable, takes bare `.sh` basenames only (a value with a separator, with `..`, absolute, or not ending in `.sh` is refused at invocation as `input.value.rejected` before any filesystem operation), is sorted and deduplicated, and selects profile files under `--profiles-dir` or the derived default directory, while the hook stays governed by `--hook` and its derived default; containment is syntactic, and a symlink inside the declared directory is followed as delivered. `PROVIDER_MIGRATE_SOURCE_MAX_BYTES` rises from 65536 to 262144 so the installed reference-host hook (75,217 bytes, 1,672 lines) is read as data and refused for its construct (`shell-construct`), never for size; the 2,000-line and 64-source caps stand, an over-cap source is skipped naming the source and the bound and is never truncated, and no operator flag for a bound is added. Parsing stays static: nothing is executed, sourced, word-split, or evaluated. `--write` stays create-only: with skipped sources it writes the mapped proposal with a header naming each skipped source and its reason and exits 1, an accepted relaxation of the predecessor's fail-closed posture whose only guards are that header, exit 1, create-only, and the operator guide; with no mappable name it refuses and writes nothing. A recognised flag name whose literal is not mappable is disclosed `unmapped` by name and omitted, never refused at the mapping stage. Retiring or freezing the command in favour of the conversion guide alone is weighed and rejected as part of the decision the human accepts at the pull-request review. Measured with the delivered parser, every profile file and the hook in the reference host's legacy directory is outside the grammar at file granularity, so the verdict there is the total refusal naming nine skipped sources: this record makes that refusal complete, per source, and honest about each reason, and it does not make a dynamic profile mappable."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os provider policy: the legacy provider migration command's per-source verdict, source selection, and declared read bounds"
decision_scope: repo
review_date: null
business_impact: "The migration stops being all-or-nothing, so the story that owns the migrator gaps closes on its acceptance criteria without teaching the tool shell: a mixed directory maps its static files, and the operator's real hook is refused for what it is with a procedure to follow. On the reference host nothing maps, and the record says so; the value there is a complete, honest verdict instead of one opaque refusal."
customer_impact: "An operator can name the profile files to migrate and reads a verdict that accounts for every source: each mapped one, and each skipped one with its reason and line, never its content. A skipped source no longer costs the static ones, a partial result never exits 0, a run that maps nothing refuses and names every unmapped name, and a dynamic profile or a program-shaped hook comes with a documented procedure."
classification:
  domains: [contracts, tooling, operations, security]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: moderate
  stakes: high
  urgency: medium
  uncertainty: medium
  blast_radius: team
  recurrence: one-off
governance:
  driver: "@decision-advisor (GH-375: the record the change requires before its specification cites a narrowing of TDR-0061)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-375 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@pm (GH-375 clarify_scope: the ticket's acceptance criteria and required behaviours, quoted verbatim, and the scope ruling of 2026-12-05, recorded here as a contribution and not as the authority for this record's scope)"
    - "@spec-writer (GH-375 specification v1.1: F-1 to F-9, DEC-1 to DEC-14, and the eighteen acceptance criteria that resolve the six questions this record's first draft left open)"
    - "@decision-advisor (repository analysis, the content-blind measurement of the reference host's legacy sources, the observation of the two delivered behaviours this record moves, and this record)"
  reviewers:
    - "@readiness-reviewer (GH-375 Definition of Ready, iteration 1, 2026-12-05: findings 7 and 10 against this record's first draft, its verdict rows and its dropped by-name disclosure, and finding 13, which verified the quoted ticket text against the tracker)"
    - "@reviewer"
    - "@decision-critic (independent challenge of this record's first draft, 2026-12-05: REWORK with findings RC-1 to RC-4; this revision addresses all four)"
    - "Human owner (GH-375 pull-request review: the narrowing of a non-negotiable constraint, the rejection of retiring or freezing the command, and the accepted risks are the owner's to accept)"
  performers:
    - "@spec-writer (the verdict, selection and bound contract)"
    - "@test-plan-writer (the mixed-directory, skip-matrix, selection, cap-edge and exit-projection oracles)"
    - "@coder (reader, parser, command grammar, exit projection, help text, and the byte constant)"
    - "@doc-syncer (the provider-engine and result-contract pages, the two operator guides, the M1 provider reference page and the command registry)"
    - "@committer (this record and its index row, through the commit primitive)"
  informed:
    - "Operators with a legacy profile directory: one dynamic file no longer costs the static ones, and the verdict names every skipped source"
    - "Security reviewers: the credential firewall is unchanged and covers the new skip entries"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers:
    - "@decision-critic: REWORK, four findings (RC-1 to RC-4), against the first draft of 2026-12-05; this revision addresses RC-1 to RC-4. The by-name disclosure of TDR-0061 D3 is preserved in the total refusal instead of being narrowed without record (RC-1); the verdict contract is aligned with the final specification; the retire-or-freeze alternative and the predecessor's revisit triggers 2 and 4 are given dispositions; and the remaining risks and accepted risks are recorded. Verdict and findings as relayed by @pm; the review text is not part of this record."
revisit_triggers:
  - "A real profile set is refused `dynamic-value` or `shell-construct` in a shape that is mechanically translatable (for example a bare reference to a variable the same file assigns a literal): extend the subset with a named pattern and tests, as TDR-0061 revisit trigger 1 provides, and never by adding an execution path. The measurement in this record is the first evidence that the trigger is live."
  - "Line-level disclosure is proposed, skipping the offending line and keeping the static assignments of the same file: that is a new decision, because an assignment inside an `if` or `case` block would then read as unconditional. It is never slipped into the per-source isolation this record decides."
  - "The installed hook grows past the retained 2,000-line cap and is skipped for size again: re-decide the line cap with that evidence, and never by an operator flag for a bound."
  - "Operators are observed reading exit 1 as failure and discarding a partial proposal: re-decide the exit projection of a partial verdict as its own decision, and never by making a partial run exit 0."
  - "A skipped source is reported without a reason or a location, is reported with content, or is missing from the verdict: that is a defect against this record's C-1 and C-3, not a migration nicety."
  - "A credential value is ever observed in a proposal, report, skip entry, diagnostic, or log: stop and treat it as a security defect (TDR-0061 revisit trigger 3, retained)."
  - "A second real host is measured and, like the reference host, holds no whole file inside the grammar: the low-confidence assumption behind this record's migration value (Evidence, the assumption about other hosts) has then failed twice, and TDR-0061 revisit trigger 4, retiring the command, is reopened with that evidence and weighed against the verdict's diagnostic and selection value."
  - "An operator is observed committing a partial document uncompleted and the engine runs without the skipped sources' policy: re-decide to refuse `--write` on a partial verdict, keeping the data-bearing partial run without `--write`."
  - "A name mapped from an admitted source is shown in live use to be overridden by a skipped source's dynamic declaration of the same name: re-decide what a skip entry names (for example the names the skipped source declares before its first refused construct, names only and never a value), and never by widening the grammar."
links:
  related_changes: ["GH-375", "GH-350", "GH-374"]
  supersedes: ["TDR-0061"]
  superseded_by: []
  spec:
    - "doc/changes/2026-12/2026-12-05--GH-375--provider-migration-robustness/chg-GH-375-spec.md"
    - "doc/spec/features/feature-provider-engine.md"
    - "doc/spec/features/feature-config-layer.md"
    - "doc/spec/features/feature-result-contract.md"
  contracts:
    - "packages/core/src/contracts/provider.ts"
    - "packages/core/src/contracts/error-table.ts"
    - "packages/core/src/provider/migrate.ts"
    - "packages/adapters/src/file/provider-migrate-source.ts"
    - "packages/cli/src/commands/provider.ts"
    - "packages/cli/src/index.ts"
    - "packages/cli/src/projection.ts"
  diagrams: []
  decisions: ["TDR-0061", "ADR-0007", "TDR-0002", "TDR-0005", "TDR-0019", "ODR-0004", "ODR-0007"]
  experiments: []
  metrics: []
  roadmap_items: ["M4-S17"]
---

# TDR-0087: Legacy Provider Migration Isolates Each Source and Returns a Disclosed Partial Verdict: `--file` Selection, a 256 KiB Byte Cap, a Whole-Run Refusal When No Name Maps, and a Partial `--write` That Names Every Skip in Its Header (TDR-0061 C-3 Amended)

> **Traceability.** Change GH-375 (milestone story M4-S17). Its ticket requires per-file isolation with a verdict naming every mapped and every skipped source (required behaviour 1, AC1, AC4), selection by file (required behaviour 2), a hook either admitted at a size that fits or refused with an explicit operator procedure (required behaviour 3, AC2), no shell evaluation (required behaviour 4, AC3), and an operator guide for dynamic profiles (required behaviour 5). Its specification v1.1 (F-1 to F-9, DEC-1 to DEC-14, and the eighteen acceptance criteria AC-F1-1 to AC-NFR7-1) states the verdict contract in one place and resolves this record's six questions. Supersedes **TDR-0061 C-3 and its restatements, by scoped supersession** (ODR-0004 DC-5); every other clause of TDR-0061 stands.

## Context

- **FACT:** TDR-0061 (GH-350) delivered `provider migrate legacy` as a bounded declarative reader and made its refusal non-negotiable and whole-run: any construct outside the subset refuses the entire run with `provider.migrate.refused` (exit 1) and one closed reason, naming the source file and line; no proposal is emitted alongside a refusal and no file is written (TDR-0061 C-3, `Negotiable: no`, lines 109-114). The same rule is restated in its summary, its Decision D2, its selected alternative, and its attestation.
- **FACT:** The delivered command behaves that way at every stage (`packages/cli/src/edge.ts:5752-5838`): a read failure returns the whole-run refusal (`:5766-5773`) and so does the first parse failure (`:5775-5785`), the mapping stage (`:5786-5797`), validation (`:5798-5808`) and `--write` (`:5810-5836`). The reader checks size first from the stat entry, so an over-cap path is refused before its text is allocated (`packages/adapters/src/file/provider-migrate-source.ts:108-117`), and it lists a directory's `.sh` files in sorted order (`:179`).
- **FACT:** Three caps bound a read, all declared in one place: `PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 65536`, `PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000`, `PROVIDER_MIGRATE_MAX_SOURCES = 64` (`packages/core/src/contracts/provider.ts:186-188`).
- **FACT:** Two delivered behaviours move under this record, both observed on 2026-12-05 by running the delivered command without `--write` on a scratch directory.
  - A run whose admitted names are all `unmapped` is a delivered exit 0: a success envelope, an empty `mapped` list, and the names disclosed in the proposal header. The validator merges the proposal's `provider` branch over the shipped defaults, so an empty branch validates (`packages/cli/src/edge.ts:5343-5364`).
  - A recognised flag name whose literal is not mappable is a delivered whole-run refusal: `provider.migrate.refused (dynamic-value)` with the summary "declares ADOS_ZAI_QUOTA_DISABLED; only the literals 0 and 1 are mappable" (`packages/core/src/provider/migrate.ts:425-435`).
- **FACT:** The installed reference-host hook (`<home>/.<priorWorkingName>/hooks/pre-opencode-iteration`, a symlink into the operator's configuration repository) measures 75,217 bytes and 1,672 lines at that repository's tip of 2026-11-23. The 75,215 bytes that the GH-374 evidence captured on 2026-11-20, and that the ticket rounds to 75 KB, is the same file at the two commits before the tip. Each of its eight most recent revisions (2026-10-30 to 2026-11-23) is between 72,830 and 75,298 bytes and between 1,631 and 1,674 lines: the byte cap is what blocks it, and the line cap admits it with at least 326 lines to spare. It is not a repository file; the repository ships two hook examples, of 13,681 and 8,177 bytes (`scripts/hooks/pre-opencode-iteration-zai.sh`, `scripts/hooks/pre-opencode-iteration-owner-hold.sh`).
- **FACT:** The GH-374 evidence artifact already records the reference host's two independent whole-run refusals, `oversized-source` at the hook and `dynamic-value` at the first profile's line 11, and states that the profile directory is all-or-nothing because there is no per-file selection (`doc/changes/2026-11/2026-11-20--GH-374--provider-policy-adoption/migration-output.md`, pinned by `tests/structure/provider-policy-adoption-reference.test.ts:1597-1610`). The owner disposition it records (2026-11-20) is binding in that change: the migrator is not extended to parse shell, policy is authored declaratively from the legacy files' intent, the hook is retired rather than migrated, and the migrator gaps are tracked as M4-S17 (`chg-GH-374-spec.md:134`, `:448`, `:798`).
- **FACT:** GH-375 is M4-S17. Its acceptance criteria and required behaviours, as quoted verbatim by `@pm` at clarify_scope on 2026-12-05 and verified against the tracker by the readiness gate the same day (its finding 13; this record's author does not read the tracker):
  - AC1: "A directory containing one dynamic profile and several static profiles maps every static profile and names the dynamic one as skipped, exit code declaring the partial result." The directory is synthetic; it is not the reference host's directory.
  - AC2: "`~/.ados/hooks/pre-opencode-iteration` (75 KB) is either migrated or refused with a documented, executable operator procedure."
  - Required behaviour #5: "The operator guide states what to do when a profile is dynamic: which intent to carry into provider.profiles (seats, chains, peak windows, budgets) and how to prove it with provider simulate."
- **FACT:** Measured on the reference host on 2026-12-05 with the delivered parser, content-blind (counts, reasons and line numbers only; no name or value was read out). With the byte cap raised and the grammar unchanged, 9 of 9 sources are skipped and 0 names map: the eight profile files as `dynamic-value` (first offending lines 11, 13, 13, 22, 27, 31, 40, 45) and the hook as `shell-construct` at line 133. A line census of the eight profile files (961 to 6,896 bytes, 24 to 118 lines), under the parser's own regular expressions, counts 112 static assignments, 95 dynamic-valued assignments (77 bare references to a shell variable, 12 other parameter expansions, 6 command substitutions), 29 dynamic non-assignment lines and 25 shell-construct lines; none declares a credential-shaped name. Two files hold no static assignment; across the eight the static-assignment counts are 0, 0, 1, 12, 17, 26, 28, 28. Of the hook's 1,672 lines, 531 are blank or comments, 81 are assignments the grammar admits (three with credential-shaped names), and 1,060 are statements or values it refuses: it is a program.
- **FACT:** TDR-0061 foresaw this outcome and bounded it. It carried "the common legacy profile is a list of simple assignments" as an ASSUMPTION whose failure means "the subset would help fewer operators; refusals would dominate" (TDR-0061 §Evidence, line 185), and rated its confidence on the promise that low usefulness "degrades to refusals plus documentation, never to unsafe behaviour" (line 335).
- **FACT:** The verdict's exit code has a delivered carrier. A command definition may declare `exitProjection(data, brand)`: "A negative verdict is still a success envelope (data present); only the exit number comes from this projection. Handlers never choose an exit literal" (`packages/cli/src/index.ts:85-90`, applied at `:666-670`). The provider command already declares one (`packages/cli/src/commands/provider.ts:368-369`), and `packages/cli/src/projection.ts:10-15` is the only module permitted to contain exit digits (`success` 0, `user-validation` 1, `platform-provider` 2, `attention` 1).
- **FACT:** The refusal identity's closed reasons number eight in delivery (`no-source`, `unreadable-source`, `oversized-source`, `shell-construct`, `dynamic-value`, `target-exists`, `proposal-invalid`, `no-checkout`; `packages/core/src/provider/migrate.ts:24-33`). TDR-0061 D5 lists seven; `no-checkout` was added by the `--write` path. A test pins the set and its size (`tests/behaviour/provider-migrate.test.ts:984-1000`).
- **FACT:** The scoped-supersession form is settled. The successor "supersedes **only** the clauses that move, leaves every other clause in force, records the partial supersession in `links.supersedes`", and does not set `superseded_by` on the predecessor, "whose statuses stay `Proposed` and whose files are not edited" (ODR-0007 §Scoped Supersession, line 496, following ODR-0004 DC-5; applied to a `Negotiable: no` clause by TDR-0082). `doc/decisions/` is an immutable corpus for the forbidden-literals check, and TDR-0061 has no row in the binding register, so the register owes no row.
- **FACT:** The GH-375 specification v1.1 states the verdict contract in one place (its §8.6 and Appendix A) and resolves the six questions this record's first draft left to it (its §14, OQ-1 to OQ-6, carried by DEC-3 and DEC-8 to DEC-11). This revision carries those resolutions, so the record and the specification state one contract.
- **FACT:** This record's first draft was challenged twice on 2026-12-05. The readiness gate (iteration 1) found its verdict rows inconsistent with the specification (finding 7) and found that the all-unmapped refusal had dropped the by-name `unmapped` disclosure the provider-engine page promises, a narrowing recorded nowhere (finding 10). An independent `@decision-critic` challenge returned REWORK with four findings, RC-1 to RC-4 (verdict and findings as relayed by `@pm`; the review text is not part of this record). This revision addresses them: the by-name disclosure is preserved in the total refusal (RC-1); the verdict contract follows the specification; the alternative of retiring or freezing the command is weighed, and the predecessor's revisit triggers 2 and 4 are given dispositions; and the remaining risks and accepted risks are recorded.
- **Why now:** AC1 contradicts TDR-0061 C-3 as delivered: a skipped source beside emitted data is the partial artifact C-3 forbids. The guide is explicit that a violation of a `negotiable: no` constraint "is disqualifying by definition and must not be waved through", so the only lawful path past it is a decision that supersedes it. The change's pm-notes require that record, authored in this change and cited by its specification.

## Problem Framing (Clarified)

TDR-0061 answered "what may the migration do with a shell file?": read a bounded declarative subset and refuse everything else. It left a second question implicit: **when one source is refused, how much of the run does that refusal take with it?** Its answer, the whole run, is safe and is the obstacle. Three problems are tangled together.

1. **Blast radius.** The unit of refusal is the run, so one unsupported source discards every mappable one, and the operator cannot narrow the input by name.
2. **Honest reason.** A cap exists to bound the read. The 64 KiB byte cap encoded an assumption about profile size, the installed hook falsifies it, and the operator is told the hook is too large when the truth is that it is a program, whose remedy is different.
3. **Exit honesty.** Once a run can complete with skipped sources, that result must not read as success.

**What this decision does not solve.** It does not make a dynamic profile mappable, because the grammar stands. The measurement above is the root cause: on the reference host every profile file is outside the assignment-only grammar at file granularity, so per-source isolation yields the total refusal there, nine sources skipped and none admitted. Whole-run refusal and the 64 KiB cap amplify that cause; they are not it. Two extensions were weighed for the reference host and are not decided here: line-level disclosure (an assignment inside an `if` or `case` block would read as unconditional) and resolving variable references inside a file (a computed value, which TDR-0061 D3 forbids). Both are deferred by this record. The PM's scope ruling of 2026-12-05 and the specification's §7.2 and §7.3 concur, and the boundary belongs to what the human decider accepts at the pull-request review.

**A fourth question the first draft left implicit: is the command worth keeping?** On the reference host nothing maps, and the operator hand-authors policy from the legacy files' intent, which has been the owner's path since 2026-11-20. So retiring or freezing the command and closing the story with the conversion guide alone is a genuine alternative, and it is the one alternative that needs no supersession of a non-negotiable constraint. It is weighed as ALT-4 below and rejected. That rejection is part of the decision the human decider accepts at the pull-request review; it is not a question the PM closes.

**The decision question.** Under what contract may one legacy source be refused while others are mapped, so that the refusal is disclosed, bounded, static, and never mistaken for success?

## Constraints (Hard Requirements)

### C-1: Every selected source is accounted for exactly once

- **Statement:** Each selected source is read and classified on its own. It appears in the verdict exactly once, either as admitted (inside the grammar; its recognised names mapped and its unrecognised names disclosed `unmapped` by name under TDR-0061 D3) or as skipped. A skipped entry carries the source path, one reason from the closed set, and a line where the grammar located the construct; it never carries content. A skipped source never aborts another source and never changes another source's mapped names. The mapping stage never ends a run: a recognised name whose literal is not mappable for its target is disclosed `unmapped` by name and omitted, and its source stays admitted. A name declared by more than one admitted source is carried once, from the source first in selection order.
- **Source:** AC (AC1; AC-F1-3) + prior decision (TDR-0061 D3; driver 3, narrowed in scope)
- **Verification:** test (the AC1 mixed directory; one verdict row per selected present source; a skipped source in first, middle and last position; a skipped source leaves every other source's mapped names unchanged; a flag name with a non-mappable literal leaves its source admitted with the name in `unmapped` and its literal in no output)
- **Negotiable:** no

### C-2: No execution, on the skip path as everywhere else

- **Statement:** A skipped source is classified by the same static line grammar as an admitted one. The migration never invokes a shell, never `source`s or evaluates a file, never performs word splitting or glob expansion, never reads the environment, and never calls the network. `source`, command substitution and conditionals are refused per source and never executed.
- **Source:** prior decision (TDR-0061 C-1; ADR-0007 C-2; TDR-0019)
- **Verification:** test (structure test: no child-process, shell, `eval` or `Function` reference in the module; a fixture whose skipped source contains a command substitution executes nothing, asserted by a canary side-effect file that is never created)
- **Negotiable:** no

### C-3: The credential firewall covers skip entries

- **Statement:** The name-first firewall of TDR-0061 C-2 is unchanged and extends to the verdict: no skip entry, report, header, refusal summary, diagnostic or log carries the value of a credential-shaped name. Because such a name is recognised before its value is examined and its value is discarded at the parse boundary, a credential-shaped assignment is never the cause of a skip.
- **Source:** prior decision (TDR-0061 C-2, D5); AC (no credential values)
- **Verification:** test (canary fixtures with distinctive fake secrets in a skipped source and in an admitted one; byte scan of stdout, stderr, envelope and any written file, across all three verdicts)
- **Negotiable:** no

### C-4: A partial verdict never reads as success, and neither does an empty one

- **Statement:** The exit code is 0 only when at least one source is admitted, no source is skipped, and at least one name is mapped. A run with at least one admitted and at least one skipped source, and at least one mapped name, is a partial verdict: it returns the validated proposal and the report as data and exits 1. With `--write` it creates the document with a header naming each skipped source and its reason, and exits 1. A run with a non-empty selected set and no mappable name is a total refusal: no proposal, no write, and no target directory created.
- **Source:** AC (AC1, "exit code declaring the partial result"; AC-F2-3) + internal standard (TDR-0005: exit codes are a projection, and the projection module is the only module permitted to contain exit literals)
- **Verification:** test (exit 0 for a clean run; exit 1 with data present for a partial run; exit 1 for every total refusal with no proposal, the human-mode summary on the diagnostic stream, an error envelope and no `data` member under `--json`, and no write; no exit digit literal added outside `packages/cli/src/projection.ts`)
- **Negotiable:** no

### C-5: Selection is by name, bounded, and contained syntactically

- **Statement:** `--file <name>` is repeatable and takes a bare basename ending in `.sh`. A value containing a path separator, containing `..`, absolute, or not ending in `.sh` is not a basename: it is refused at invocation as the delivered input refusal `input.value.rejected`, before any filesystem operation, and it never widens the read set. The selected set is sorted and deduplicated, so flag order and repetition are not inputs. `--file` selects profile files under `--profiles-dir`, or under the derived default directory when that flag is absent; when it is present the directory is not listed; and it never selects the hook, which stays governed by `--hook` and its derived default path. A named file that is absent is reported skipped `no-source` by name, and a named path that exists but is not one readable regular file is reported skipped `unreadable-source` by name; neither aborts the other named files. Containment is a property of the constructed path: a bare basename cannot add a path segment or escape the declared directory syntactically, and a symlink inside the declared directory is followed as the operator placed it, as delivered.
- **Source:** AC (required behaviour 2; AC-F3-1, AC-F3-2, AC-F3-3) + prior decision (TDR-0061 C-6 bounded reads, C-7 brand-neutral default paths)
- **Verification:** test (each of `../x.sh`, `a/b.sh`, an absolute path and `foo` is refused as `input.value.rejected` while the injected fact source records zero reads and zero listings; reordered and repeated flags produce byte-identical output with each file read once; an absent and an unreadable named file are skipped by name while the other named files map; a symlink inside the declared directory resolves as placed)
- **Negotiable:** no

### C-6: Declared caps, no truncation, no bound flag

- **Statement:** `PROVIDER_MIGRATE_SOURCE_MAX_BYTES` is 262144 (256 KiB); `PROVIDER_MIGRATE_SOURCE_MAX_LINES` stays 2000 and `PROVIDER_MIGRATE_MAX_SOURCES` stays 64. A source over a cap is skipped, naming the source and the bound it crossed. The first 64 selected sources in selection order are read, and each further selected source is skipped `oversized-source` naming the source-count bound without being read. A source is never truncated to fit, and the worst case a run reads is 64 sources of 256 KiB. No operator flag raises or overrides a bound.
- **Source:** AC (required behaviour 3, a size bound that admits the installed hook; AC-F4-1, AC-F4-2) + prior decision (TDR-0061 C-6) + internal standard (least surface: an operator knob is more surface than a declared cap)
- **Verification:** test (262143 and 262144 bytes accepted and 262145 skipped naming `PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144`; 2000 lines accepted and 2001 skipped naming the line bound; 64 selected sources all read and a 65th skipped naming `PROVIDER_MIGRATE_MAX_SOURCES = 64` without being read; a fixture of the installed hook's shape, over 65536 bytes and under 2000 lines, reaches the parser and is skipped as `shell-construct`; a source over a cap is classified from its declared size where the fact source supplies one and no part of its text is ever emitted)
- **Negotiable:** no

### C-7: Every refusal stays whole-run and typed, and every delivered reason keeps its meaning

- **Statement:** One identity, `provider.migrate.refused`, keeps its category, projection and consequence, and every delivered reason keeps its meaning, `no-source` gaining a per-source scope for a named absent file without losing its whole-run meaning. The identity fires whole-run for: an empty selected set (`no-source`); a profiles directory that cannot be listed when no `--file` was given, because selection itself failed (`unreadable-source`, naming the directory); a non-empty selected set with no mappable name, whether no source is admitted or every admitted source's names are all `unmapped` (the one reason this record adds, `no-mappable-source`); an aggregate proposal that fails the delivered validator and schema (`proposal-invalid`); an existing target document (`target-exists`); and no checkout on the write path (`no-checkout`). Every other reason is a per-source skip. The invocation refusal for a malformed `--file` value is the delivered `input.value.rejected`, outside the migration reason set. No refusal emits a proposal or writes a file.
- **Source:** prior decision (TDR-0061 C-4, D5) + internal standard (fail-closed configuration)
- **Verification:** test (each whole-run refusal with no proposal and no write; each per-source reason skipping only its source; the reason set equals the delivered eight plus `no-mappable-source`; the error-table row's identity, category, projection class, consequence, summary and hint unchanged)
- **Negotiable:** no

### C-8: Deterministic

- **Statement:** Identical source bytes and an identical selected set produce byte-identical output. Each source is read at most once. Directory order, flag order and repetition are never inputs. When several skip reasons apply to one source, the first check that fails in the delivered order decides: declared byte size, readability, byte length, line count, then the grammar, whose first failing line fixes the line and the choice between `shell-construct` and `dynamic-value`.
- **Source:** prior decision (TDR-0061 C-6)
- **Verification:** test (paired-run byte equality, including reordered `--file` flags; the reason-precedence order asserted on a source that is both over a cap and outside the grammar)
- **Negotiable:** no

> **Table stakes.** TDR-0061 C-4 (the proposal is validated before it is emitted), C-5 (no runtime path reads the legacy files), and C-7 (default paths derive from the brand seam) are unchanged, every alternative below keeps them, and they are not re-scored.

## Decision Drivers

**Security drivers (ranked):**

1. **No code execution.** An importer of shell must not be a shell, whichever path classifies a file.
2. **No credential value movement.** A new output surface, the skipped list, is a new place a value must never appear.
3. **No silent omission.** Every source the operator named or the tool discovered is accounted for. A construct the tool does not understand stops its source, is reported, and moves the run off exit 0; it is never ignored.

**Operational drivers:**

4. **One dynamic file must not cost the static ones.** AC1's mixed directory is the least an operator should expect.
5. **An honest reason.** A file is refused for what it is, and the refusal names a remedy the operator can act on.
6. **Operator authorship.** The output stays a reviewed proposal, and `--write` stays create-only.

**Technical drivers:**

7. **The least surface.** One identity, a closed reason set, one new flag, no bound knob, no exit literal.
8. **Reversibility.** Report members and one constant; deleting them restores the delivered behaviour exactly.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, on the GH-375 request for the record its specification must cite.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-375 pull-request review; the AI does not accept this record.
- **Contributors:** `@pm` (the ticket's acceptance criteria and required behaviours, quoted verbatim, and the scope ruling of 2026-12-05), `@spec-writer` (specification v1.1, which resolves this record's six questions), `@decision-advisor` (repository analysis, the content-blind measurement of the reference host's sources, the observation of the two delivered behaviours this record moves, and this record).
- **Required reviewers:** `@readiness-reviewer` (iteration 1, findings 7, 10 and 13), `@reviewer`, `@decision-critic` (REWORK with findings RC-1 to RC-4 against the first draft), and the human owner.
- **Performers:** `@spec-writer`, `@test-plan-writer`, `@coder`, `@doc-syncer`, `@committer`.
- **Informed:** operators with a legacy profile directory; security reviewers.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The delivered command refuses the whole run at the first read or parse failure | FACT | `packages/cli/src/edge.ts:5766-5785` | There would be nothing to amend | High |
| A run whose admitted names are all `unmapped` is a delivered exit 0 | FACT | the delivered command on a scratch profile, 2026-12-05; `packages/cli/src/edge.ts:5343-5364` | There would be no behaviour change to disclose | High |
| A recognised flag name with a non-mappable literal is a delivered whole-run refusal `dynamic-value` | FACT | `packages/core/src/provider/migrate.ts:425-435`; observed 2026-12-05 | The mapping-stage disclosure would change nothing | High |
| The installed reference-host hook is 75,217 bytes and 1,672 lines at the configuration repository's tip `72b9ee8`, and was 75,215 bytes at `c38b34b` and `987ecad` | FACT | `wc -c` and `wc -l` on 2026-12-05; the history of that repository; the GH-374 artifact, line 69 | The byte cap would not be the blocking bound | High |
| Each of its eight most recent revisions exceeds 65,536 bytes and stays under 2,000 lines | FACT | the same history, 2026-10-30 to 2026-11-23 | A raised byte cap would not admit the file | High |
| With the byte cap raised, the hook is refused `shell-construct` at line 133 | FACT | the delivered `parseProviderMigrateSource`, 2026-12-05 | AC2's refusal would carry a size reason | High |
| Every profile file and the hook of the reference host's legacy directory is outside the grammar at file granularity (9 of 9 skipped) | FACT | the delivered parser and a line census under its own regular expressions, 2026-12-05; it agrees with the GH-374 artifact | Per-source isolation would map something on the reference host | High |
| The ticket authorises the robustness work and its AC1 names a synthetic mixed directory, so the reference host's profile set producing a proposal is not an acceptance criterion | FACT | the GH-375 ticket, quoted by `@pm` and verified against the tracker by the readiness gate (finding 13), 2026-12-05 | The decision would be mis-scoped for its ticket | High |
| The quoted ticket text is verbatim | FACT | readiness gate iteration 1, finding 13 (the ticket loaded from the tracker) | A misquoted criterion would re-scope this record | High |
| The owner's disposition of 2026-11-20: the migrator is not extended to parse shell, and the hook is retired rather than migrated | FACT | GH-374 artifact §Disposition; `chg-GH-374-spec.md:134`, `:448`, `:798` | A grammar extension would be in scope | High |
| A data-bearing exit-1 verdict needs no new exit literal | FACT | `packages/cli/src/index.ts:85-90`, `:666-670`; `packages/cli/src/commands/provider.ts:368-369`; `packages/cli/src/projection.ts:10-15` | The result contract would need a new carrier | High |
| 262,144 admits every recent revision of the installed hook (at most 75,298 bytes) and keeps the worst case at 64 sources of 256 KiB, 16 MiB | FACT | arithmetic over the measured sizes | The cap would admit nothing or bound nothing | High |
| The six questions this record left open are resolved, one contract for record and specification | FACT | `chg-GH-375-spec.md` v1.1 §14 (OQ-1 to OQ-6) and §15 (DEC-3, DEC-8 to DEC-11) | The contract would be decided in delivery | High |
| Legacy directories on other hosts contain whole files inside the grammar | ASSUMPTION | none: only the reference host was measured | Per-source isolation would be diagnostic everywhere and its migration value nil; revisit trigger 7 fires on a second such host | Low |
| Operators read the skipped list and complete the document by hand after a partial `--write` | ASSUMPTION | solo-developer operating model, as TDR-0061 assumed | A committed document would omit the skipped sources' policy (Accepted risks, 2); revisit trigger 8 fires on the observation | Medium |
| Machine consumers read the result envelope, not only the exit code | ASSUMPTION | the typed result contract `delivery.result.v1` | A consumer would discard valid partial data | Medium |

## Mental Models & Techniques Used

- **Fault isolation.** Contain a failure to the smallest unit whose meaning is self-contained. For a file reader that unit is the file: a profile file is policy on its own, so one file's refusal says nothing about another's.
- **Inversion.** What would make per-source isolation harmful? A skip that is silent, a skip that leaks a value, a skip that lets a run pass as clean, and a selection that reads where it was not asked to. C-1, C-3, C-4 and C-5 are those inversions made constraints.
- **Inversion of the predecessor's posture.** TDR-0061's fail-closed rule protected the operator from a committed document built on an incomplete read. A partial `--write` gives up that protection on purpose, so the honest form of the trade is to name exactly what replaces it and nothing more (D5).
- **First principles on bounds.** A cap bounds the read; it does not encode an expectation about file shape. The byte cap is set so that the measured file and its recent history fit with margin (about 3.5 times the largest observed revision) while the worst case stays finite and declared.
- **Second-order thinking.** Raising the cap changes the hook's reason from size to construct, and with it the operator's remedy: from making a file smaller to declaring the policy and retiring the hook. A partial `--write` consumes the create-only slot, so the skipped sources are completed by hand, and the header carries that list into the committed document. Exit 1 comes to mean two things, so the envelope carries the distinction. A refusal that carries no proposal can also carry no disclosure, so a run that maps nothing would lose the by-name list unless the refusal itself names it.
- **Root cause versus symptom.** Why does the reference host migrate nothing? Because every profile file is refused. Because each holds dynamic values, and most `source` shared files. Because shell profiles are programs. Because the grammar reads only data. Because reading shell safely means refusing it. The run-level refusal amplifies that chain; it is not a link in it.
- **Measured evidence over assumption.** TDR-0061's assumption about the common profile shape is measured here on one real host and is false there at file granularity. The record carries the measurement where the assumption stood, and it observes the two delivered behaviours it moves instead of describing them from the code.

## Alternatives Considered

### Per-Alternative Constraint-Compliance Evaluation

| | C-1 accounted once | C-2 no execution | C-3 firewall | C-4 no false success | C-5 selection | C-6 caps | C-7 typed refusals | C-8 deterministic |
|---|---|---|---|---|---|---|---|---|
| ALT-0 keep the whole-run refusal | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ | ✅ |
| ALT-1 whole-run refusal plus `--file` | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ |
| ALT-2 add an `--hook-max-bytes` flag | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ | ✅ |
| ALT-3 execute or shell-parse the hook | ✅ | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ | ❌ |
| ALT-4 retire or freeze the command | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ | ✅ |
| ALT-5 per-source isolation, partial verdict, `--file`, 256 KiB (selected) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

Legend: ✅ passes · ❌ fails · ⚠️ passes only via an accepted-risk exception (none claimed).

### Alternative 0: Do Nothing, Keep the Whole-Run Refusal

- **Eligibility:** Not eligible (fails C-1, C-5, C-6).
- **Summary:** TDR-0061 C-3 as delivered: any refused source ends the run; three flags; a 65,536-byte cap.
- **Constraint compliance:** One refused source discards every mappable one (C-1); an operator cannot name files (C-5); the installed hook is refused for size (C-6). No partial verdict exists, so C-4 holds trivially.
- **Driver fit:** Shares the two security drivers every static option has; fails drivers 4 and 5.
- **Pros:** Zero new surface; the simplest refusal model.
- **Cons:** AC1 and AC2 are unmet. On the reference host the run refuses at the hook's size before any profile is parsed, and the operator learns nothing about the eight profile files.
- **Why rejected:** The ticket's acceptance criteria contradict this state, and a contradiction of a `negotiable: no` clause is lawful only through a superseding decision.

### Alternative 1: Keep the Whole-Run Refusal and Add `--file` Selection Only

- **Eligibility:** Not eligible (fails C-1; with the caps unchanged, C-6).
- **Summary:** Add `--file` so an operator can name the files to migrate, and keep refusing the whole run when any named file is refused.
- **Constraint compliance:** A refused named file still ends the run (C-1). The caps are unchanged, so the hook, read from its default path unless `--hook` moves it, still refuses the run for size before any parse (C-6).
- **Driver fit:** Serves driver 4 only for an operator who knows in advance which files are static, and takes that knowledge back on the first mistake.
- **Pros:** One flag; the refusal model stays as simple as the delivered one.
- **Cons:** Selection without isolation is a guess with no recovery. On the reference host it has nothing to admit: every profile file is outside the grammar, so each selection refuses at its first dynamic line.
- **Why rejected:** It leaves the cause of AC1's failure in place. The refusal still belongs to the run, so one unsupported source still costs every static one, named or not, and the operator's real directory still cannot be migrated in part.

### Alternative 2: Add an `--hook-max-bytes` Operator Flag

- **Eligibility:** Not eligible (fails C-1, C-5, C-6).
- **Summary:** Keep the declared 65,536-byte cap and let an operator raise it for the hook at each invocation.
- **Constraint compliance:** A bound flag is the surface C-6 forbids. The refusal stays whole-run (C-1) and no selection is added (C-5).
- **Driver fit:** Serves driver 5 for one file; fails driver 7.
- **Pros:** No constant changes; the default read bound stays small.
- **Cons:** An operator knob is more surface than a bounded declared cap that admits the measured file. The refusal names the bound either way, so the knob buys nothing the cap does not. It is per invocation, so the same operator re-decides the same bound on every run, and a flag for one file class invites a flag for the next.
- **Why rejected:** The bound is a property of the reader, declared once and tested at its edges, not an operator decision.

### Alternative 3: Execute or Shell-Parse the Hook

- **Eligibility:** Not eligible (fails C-2, C-3, C-6, C-8).
- **Summary:** `source` the hook in a subshell to learn its parameters, or parse it with a shell-aware parser that resolves constructs.
- **Constraint compliance:** Executes operator code (C-2); reads and can emit credential values, and the installed hook declares three credential-shaped names (C-3); reads without a declared bound (C-6); depends on the ambient environment, so its output is not reproducible (C-8).
- **Driver fit:** Best on convenience; disqualified on both security drivers.
- **Pros:** Would handle any hook.
- **Cons:** Arbitrary code execution during a migration; credential exfiltration risk; non-reproducible output.
- **Why rejected:** Disqualifying. It violates the no-execution invariant and the migrated posture, exactly as TDR-0061's ALT-1 was rejected, and the owner's disposition of 2026-11-20 rules it out for these inputs.

### Alternative 4: Retire or Freeze the Command and Close the Story with the Conversion Guide Alone

- **Eligibility:** Not eligible against the constraints this record derives from the ticket (fails C-1, C-5, C-6). It is the one alternative that needs no supersession of TDR-0061 C-3.
- **Summary:** Leave the command as delivered, or make it refuse with a pointer to the guide, and close M4-S17 on the operator guide alone: every operator hand-authors provider policy from the legacy files' intent and proves it with `provider simulate`, as the owner did on the reference host.
- **Constraint compliance:** No verdict accounts for a source (C-1); no selection exists (C-5); the installed hook stays refused for size (C-6). It executes nothing and moves no credential value (C-2, C-3), it changes no refusal semantics (C-7), and with no exit 0 and no partial verdict C-4 holds trivially.
- **Driver fit:** Strong on driver 7 in one reading, because it removes surface instead of adding it, and on driver 6, because authorship stays wholly with the operator. It fails drivers 4 and 5.
- **Pros:** Zero new surface, and one execution-adjacent reader retired. No non-negotiable constraint is narrowed. It is the path the reference host takes in any case, offered as the only path.
- **Cons:** It declines the work the ticket authorises: per-file isolation, selection by file, and the hook's size posture (the ticket's required behaviours 1 and 2, AC1 and AC4). The refusal stays misattributed, because the hook is reported as too large and not as a program. A host that holds declarable files keeps losing all of them to one dynamic file. And a retirement would fire TDR-0061 revisit trigger 4 on one measured host, where that trigger asks for migration to have proved unnecessary.
- **Why rejected:** The ticket explicitly authorises the robustness work, and three of its gains do not depend on the reference host's files being declarable: a verdict that accounts for every source, selection by name, and a refusal that names the construct instead of the size. The command remains useful on hosts that hold declarable files, which this record has not measured and does not assume (Evidence, the low-confidence assumption, and revisit trigger 7); for selection; and as a diagnostic. The guide is the reference-host path and the same change delivers it (required behaviour #5), so the two are complements and not rivals. **This rejection is part of the decision the human decider accepts at the GH-375 pull-request review.** The PM's scope ruling of 2026-12-05 concurs with it and is recorded as a contribution; it is not the authority for it.

### Alternative 5: Per-Source Isolation with a Disclosed Partial Verdict, `--file` Selection, and a 256 KiB Byte Cap (selected)

- **Eligibility:** Eligible (passes C-1 to C-8).
- **Summary:** Each source is classified alone; the verdict lists every source as admitted or skipped; a partial run returns data and exits 1 through the delivered `exitProjection`; `--file` names profile files; the byte cap rises to 262,144; the grammar, the firewall, the mapping and create-only `--write` stand.
- **Constraint compliance:** C-1 by the per-source verdict and a mapping stage that never ends a run; C-2 by the unchanged static grammar; C-3 by the unchanged name-first firewall and content-free skip entries; C-4 by the exit projection, the written header, and a total refusal for a run that maps nothing; C-5 by basename-only selection, sorted and deduplicated, under the declared directory; C-6 by three declared caps and no flag; C-7 by the retained identity, its delivered reasons plus one, and the fixed list of whole-run triggers; C-8 by sorted inputs, single reads and a fixed reason precedence.
- **Driver fit:** Best on all eight.
- **Pros:** Meets the ticket's acceptance criteria without teaching the tool shell; the verdict accounts for every source; a run that maps nothing refuses and still names every unmapped name; no new execution path, exit literal, identity or bound knob.
- **Cons:** On the reference host the verdict is the total refusal naming nine skipped sources, so the change is diagnostic there. Exit 1 gains a second meaning. Two delivered behaviours move, and a partial `--write` relaxes the predecessor's fail-closed posture (Accepted risks).
- **Why chosen:** It is the smallest change that satisfies the ticket's acceptance criteria lawfully, and it states its own limit.

## Decision

- **Decision:** Adopt **ALT-5**. TDR-0061 C-3 and its restatements are superseded by scoped supersession; every other clause of TDR-0061 stands.
- **Rationale (tied to drivers):** Per-source isolation is the only option that serves driver 4 without touching driver 1 or driver 2: classification stays static, so refusing one file costs nothing in safety. The raised cap and the disclosed verdict serve drivers 3 and 5, and the delivered exit carrier serves driver 7, because a partial verdict costs no exit literal.
- **What the human decider accepts at the pull-request review:** (1) the narrowing of TDR-0061 C-3, a `negotiable: no` constraint, to a per-source refusal; (2) the rejection of ALT-4, retiring or freezing the command; (3) the accepted risks recorded under Trade-offs, chief among them that a partial `--write` relaxes the predecessor's fail-closed posture; and (4) the scope boundary that no grammar is extended.

### D1: Per-source isolation and the three-way verdict

A **source** is a legacy profile file or the hook. A source is **selected** when the tool discovers it (every `.sh` file of the profiles directory, sorted, and the hook at its derived default path) or the operator names it (`--profiles-dir`, `--hook`, `--file`); a file the operator names is selected whether or not it exists. A selected source that exists is **admitted** when it is read once within the declared caps and lies entirely inside the grammar; its recognised names are mapped and its unrecognised names are disclosed `unmapped` by name, as TDR-0061 D3 delivers. Every other selected source that exists is **skipped**, recorded with its path, one reason from the closed set, and a line where the grammar located the construct.

The verdict is a function of the selected set and not of the first failure. The rows below are evaluated in order, and the first that matches decides, so a run that maps nothing is never partial.

| Order | Condition | Result | Exit |
|---|---|---|---|
| 1 | The selected set is empty: no `--file` was given, the profiles directory is absent or holds no `.sh` file, and the hook is absent | Refusal `no-source` | 1 |
| 2 | The profiles directory cannot be listed and no `--file` was given, so selection itself failed | Refusal `unreadable-source`, naming the directory | 1 |
| 3 | The selected set is not empty and no name is mappable: no source is admitted, including when every named `--file` target is absent, or every admitted source's names are all `unmapped` | Refusal `no-mappable-source`, naming every skipped source with its reason and, where the grammar located it, its line, and, when sources were admitted, each admitted source and each of its unmapped names (names only, never a value, every name named, none truncated); no proposal, no write, no target directory created | 1 |
| 4 | At least one source admitted, at least one skipped, at least one name mapped | Partial verdict: the validated proposal and the report as a success envelope carrying data; no error identity | 1 (`user-validation`) |
| 5 | At least one source admitted, none skipped, at least one name mapped | Clean: the validated proposal and the report | 0 |
| 6 | A proposal-level condition fails on a run that reached a proposal | Refusal `proposal-invalid`, `target-exists` or `no-checkout`; nothing written, no target directory created | 1 |

Three rules complete the contract.

- **The by-name disclosure survives every verdict.** In rows 4 and 5 it rides the report and the proposal header, as delivered. In row 3 the refusal itself carries it: a run whose admitted names are all `unmapped` names each admitted source and every unmapped name, so the operator keeps the hand-authoring list in the one run where the proposal disappears. This is where the first draft narrowed TDR-0061 D3 without record (critic finding RC-1); the disclosure is preserved, not narrowed.
- **Absence has two meanings, and only one is a skip.** A source kind the tool discovers and does not find keeps TDR-0061 D1's rule: it is reported `absent` as one row for that kind, not as a skip, so a machine with only one of the two kinds still migrates cleanly. A file the operator names by `--file` and that is absent is a skip (D2).
- **A name declared more than once is carried once, and the tool cannot see past a refusal.** Among admitted sources the name is carried from the source first in selection order, profiles in sorted basename order and then the hook; the later declaration is neither repeated nor an error. A name declared statically in an admitted source and dynamically in a skipped source is mapped from the admitted one, because the tool stopped at the skipped file's first refused construct and cannot know it redeclares the name. The skip disclosure is the only guard (Accepted risks, 4).

### D2: `--file` selects profile files by bare basename

`--file <name>` is repeatable. Its value is a bare basename ending in `.sh`. A value containing a path separator, containing `..`, absolute, or not ending in `.sh` is not a basename: it is refused at invocation as the delivered input refusal `input.value.rejected`, at exit 1 and before any filesystem operation, exactly as a foreign flag is refused. It is never resolved against the filesystem, so it can never widen the read set.

**Containment is a property of the constructed path, not of what the path points to.** A bare basename cannot add a path segment or escape the declared directory syntactically. A symlink inside the declared directory is followed as the operator placed it, as delivered, exactly as the delivered reader follows the installed hook's symlink (specification NFR-8 and assumption A-6). The containment claim of this record is this syntactic one and no stronger one.

The named set is sorted and deduplicated. When `--file` is present the directory is not listed and only the named files are selected; the directory is never itself a report row on that path. When `--file` is absent every `.sh` file of the directory is selected, sorted, as delivered. The files resolve under `--profiles-dir`, or under the derived default directory when that flag is absent (TDR-0061 C-7). `--file` selects profile files only: the hook stays governed by `--hook` and its derived default path, and `--hook` keeps its delivered rule that an absent path is reported `absent`.

A named file that is absent, including when the resolved directory does not exist, is skipped `no-source` by name. A named path that exists but is not one readable regular file is skipped `unreadable-source` by name. Neither aborts the other named files. `--profiles-dir` stays single-valued, as TDR-0061 recommended: `--file` narrows the input by name inside one directory.

### D3: The declared byte cap is 262144

`PROVIDER_MIGRATE_SOURCE_MAX_BYTES` is 262144 (256 KiB). `PROVIDER_MIGRATE_SOURCE_MAX_LINES` stays 2000 and `PROVIDER_MIGRATE_MAX_SOURCES` stays 64. An over-cap source is skipped, naming the source and the bound it crossed in the delivered message shape (`is <n> bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144`), and its text is never truncated. The source cap is applied in selection order, profile sources and then the hook: the first 64 selected sources are read, and each further selected source is skipped `oversized-source` naming `PROVIDER_MIGRATE_MAX_SOURCES = 64` without being read. The worst case a run reads is therefore 64 sources of 256 KiB, 16 MiB. No flag raises or overrides a bound. The effect on the installed reference-host hook is that it is read as data, 75,217 bytes within 262,144 and 1,672 lines within 2,000, and skipped for its construct, `shell-construct` at line 133, with the remedy that follows from the construct.

### D4: Parsing stays static

The grammar of TDR-0061 D2 is unchanged and classifies skipped and admitted sources alike: blank lines, comments, and `NAME=value` or `export NAME=value` with a single-quoted, double-quoted or bare token value. `source`, command substitution and conditionals are refused per source and never executed. The credential firewall of TDR-0061 D5 is unchanged and covers skip entries: a skip entry carries a path, a reason and a line, and never content.

### D5: `--write` on a partial verdict

`--write` stays create-only (TDR-0061 D4): an existing document refuses `target-exists` and is never modified. With skipped sources it writes the mapped proposal, whose header names each skipped source and its reason beside the sources read and the unmapped names, and the run exits 1. With no mappable name it refuses and writes nothing, and creates no target directory.

Why `--write` still writes on a partial verdict: a host whose default hook is a program yields a partial verdict on every run, so a rule that writes only on a clean run would leave `--write` unusable there. The written header carries the skipped list into the committed document, so the partial state is readable from the document itself and not only from the terminal.

**This is an accepted relaxation of the predecessor's fail-closed posture, and the record names it as such.** TDR-0061 C-3 let nothing be written unless the whole run was clean, so a committed document could never rest on an incomplete read. Under this record it can: the created document omits the skipped sources' policy, and the engine will run without it. What replaces the old guard is exactly four things, and nothing else: the header names every skipped source and its reason; the run exits 1; the write is create-only, so the document is a new, reviewed artifact and never an edit of an existing one; and the operator guide carries the conversion procedure the header points to. The risk is recorded under Accepted risks with its revisit trigger, this record's trigger 8.

### D6: Refusals, the one new reason, and the exit carrier

The identity `provider.migrate.refused` keeps its category, projection class, consequence, summary and remediation hint, and every delivered reason keeps its meaning. The hint is unchanged: its first clause already tells the operator to read the named reason and file, so naming the new token in it would add nothing.

One reason is added to the closed set, and its token is final: `no-mappable-source`. It fires whole-run when the selected set is not empty and no name is mappable (D1, row 3). The refusal names every skipped source with its reason and, where the grammar located it, its line; when sources were admitted it also names each admitted source and each of its unmapped names, names only and never a value, with every name named and none truncated. It carries no proposal and writes nothing.

A partial verdict is a success envelope: data is present, and no error identity is raised. The provider command's `exitProjection` returns `user-validation` when the report carries at least one skipped source, and the projection module maps that class to exit 1. No exit literal is added outside `packages/cli/src/projection.ts`. A `--file` value that is not a bare `.sh` basename is the delivered invocation refusal `input.value.rejected`, outside the migration reason set (D2).

### D7: TDR-0061, every clause and its disposition

TDR-0061 is in `links.supersedes`; its file is not edited, its status stays `Proposed`, and `superseded_by` is not set, in the register's scoped-supersession form.

| TDR-0061 clause | What it said | Disposition | What reads now |
|---|---|---|---|
| Summary | The command refuses the whole run on any unsupported construct | **Superseded in scope** | A source is refused, not the run; the run refuses only on the whole-run triggers of this record's C-7 |
| C-1 (no execution, sourcing, splitting or ambient read) | Static tokenising only | **Retained** | Unchanged; restated for the skip path as this record's C-2 |
| C-2 (credential values are never parsed, retained, logged or persisted) | Name-first firewall | **Retained** | Unchanged; extended to skip entries and refusal summaries as this record's C-3 |
| C-3 (refusal is whole-run; never a partial migration) | Any construct outside the subset refuses the entire run; no proposal beside a refusal; no file written | **Superseded** | This record's C-1, C-4 and C-7: refusal is per source, a partial verdict is disclosed data at exit 1, a partial `--write` writes with a header naming every skip (Accepted risks, 2), and every remaining refusal still emits no proposal and writes nothing |
| C-4 (the proposal is validated before it is emitted) | The delivered validator and schema gate the output | **Retained** | The aggregate proposal is validated exactly as before |
| C-5 (no runtime dependency survives) | One-shot command; no composition reads the legacy paths | **Retained** | Unchanged |
| C-6 (deterministic and bounded) | Declared file-count, byte and line caps | **Retained; the byte cap's value moves** | 262,144 bytes, 2,000 lines, 64 sources (this record's C-6 and C-8) |
| C-7 (brand-neutral default paths) | Defaults derive from the prior working name | **Retained** | `--file` resolves under the same derived default directory |
| Driver 3 (no silent misinterpretation: a construct "must stop the run, not be ignored") | Stop the run | **Superseded in scope: stop its source** | A construct the tool does not understand stops its source, is reported with its location, and moves the run off exit 0; it is never ignored |
| D1 (command shape) | `--profiles-dir`, `--hook`, `--write`; an absent source is `absent`; neither existing refuses `no-source`; no positionals | **Amended additively** | `--file` is added (this record's D2); `no-source` fires when the selected set is empty; every other statement is unchanged |
| D2 (the bounded declarative subset) | Assignment-only grammar; a construct outside it refuses the whole run | **Grammar retained; refusal scope superseded** | The same grammar; the source is skipped with the same reason, file and line |
| D3 (mapping, mechanical only; `unmapped` is a disclosure, not a refusal) | Literal-to-literal; unrecognised names are disclosed by name | **Retained, and its disclosure preserved in the new refusal** | Unchanged for every run that emits a proposal. A run that maps nothing is now a total refusal, and that refusal names each admitted source and every unmapped name, so the by-name disclosure survives where the first draft had narrowed it (critic finding RC-1). A recognised flag name whose literal is not mappable follows D3 as well: disclosed by name, omitted, never refused |
| D4 (the proposal and `--write`) | Header names the sources and the unmapped names; `--write` is create-only | **Amended additively** | The header additionally names each skipped source and its reason; the report carries the skipped rows; a partial `--write` writes and exits 1 (this record's D5) |
| D5 (refusals, firewall, non-goals) | One identity, seven reasons, path and line never content; the non-goals | **Amended additively** | The same identity; the delivered reasons plus `no-mappable-source`; still never content; the non-goals are unchanged |
| Selected alternative ("Refusal is whole-run and typed") | The chosen design's summary | **Superseded in scope** | Refusal is typed and per source |
| Attestation ("refusal is whole-run ... and produces no partial artifact") | The compliance statement | **Superseded in scope** | A refusal produces no partial artifact: a partial result is a verdict, not a refusal |
| Verification metric (refusals that still emit a proposal or write a file: 0) | The oracle | **Retained** | Still 0 |
| Unresolved question 2 (whether `--profiles-dir` should accept several directories or a glob) | One directory; a repeated flag refused | **Retained** | One directory; `--file` narrows the input by name instead |
| Revisit trigger 1 (extend the subset by a named pattern, never by an execution path) | The reopen condition for a translatable shape | **Retained, and live** | The measurement in this record is evidence that the condition exists on a real host; this record's trigger 1 restates it |
| Revisit trigger 2 (an operator asks the tool to merge into an existing document) | A writer with provenance is a separate decision; keep `--write` create-only | **Retained, and likelier to be asked** | `--write` stays create-only and never merges. A partial `--write` creates a document that still lacks the skipped sources' policy, so the operator's next step is a hand merge; when that is asked of the tool, it stays a separate decision |
| Revisit trigger 3 (a credential value observed in a proposal, diagnostic or log) | Stop; treat it as a security defect | **Retained** | This record's trigger 6 restates it for skip entries |
| Revisit trigger 4 (migration proves unnecessary because operators re-author by hand; retire the command) | Retire rather than keep an unexercised execution-adjacent surface | **Retained, armed with evidence rather than fired** | On the reference host every action is hand re-authoring, which is one host, and the trigger asks for proof. This record weighs retiring the command now (ALT-4) and rejects it, and gives the trigger its measurable form as this record's trigger 7: a second measured host holding no whole file inside the grammar |

- **Decider:** Juliusz Ćwiąkalski, pending at the GH-375 pull-request review.
- **Conditions for revisit:** see `revisit_triggers`.

### Constraint Compliance Attestation

The chosen alternative satisfies C-1 to C-8: every selected source appears once in the verdict as admitted or skipped, with a reason and a location and never content, and the mapping stage never ends a run (C-1); classification stays static and nothing is executed, sourced, split or read from the environment (C-2); the name-first firewall is unchanged and covers skip entries and refusal summaries (C-3); exit 0 requires an admitted source, no skip and a mapped name, a partial verdict returns data at exit 1, and a run with no mappable name refuses and writes nothing (C-4); `--file` takes bare `.sh` basenames only, sorts and deduplicates them, resolves under the declared directory, never lists it, and never selects the hook, with containment syntactic (C-5); the caps are 262,144 bytes, 2,000 lines and 64 sources, an over-cap source is skipped and named, and no flag overrides a bound (C-6); the identity and its delivered reasons keep their meaning, the whole-run triggers are a fixed list, and every refusal is whole-run (C-7); identical sources and an identical selected set produce byte-identical output under a fixed reason precedence (C-8). No constraint is waived. Two consequences are accepted risks rather than exceptions, because neither violates a constraint: a delivered exit 0 becomes a total refusal, and a partial `--write` writes where the predecessor wrote nothing.

## Trade-offs & Consequences

### Positive Outcomes

- AC1 is met by construction: a mixed directory maps every static profile, names the dynamic one as skipped with its reason and line, and declares the partial result by exit code.
- AC2 is met on the refusal arm: the installed hook is refused for its construct, `shell-construct`, and the operator guide carries an executable procedure (declare the window, quota endpoint and credential reference in the provider branch; prove the policy with `provider simulate`; retire the hook), which is the remedy TDR-0061 D2 documents.
- The verdict accounts for every source in every verdict, and the skipped list doubles as the work list for hand-authoring a dynamic profile (required behaviour #5). A run that maps nothing refuses and still names every unmapped name, so TDR-0061 D3's by-name disclosure holds in all three verdicts.
- No new execution path, identity, exit literal or bound knob: one flag, one constant, one reason.

### Negative Outcomes

- **The change migrates nothing on the reference host.** Every profile file and the hook there is outside the grammar at file granularity, so the verdict after this change is `no-mappable-source` naming nine skipped sources. The change makes that refusal complete, per source, and honest about each reason; it does not make those files mappable, and hand-authoring from the files' intent stays their bridge, as the owner decided on 2026-11-20. TDR-0061's assumption about the common profile shape is false on the one host measured.
- Exit 1 means either a data-bearing partial verdict or a refusal. A consumer that reads only the exit code cannot tell them apart; the envelope does, by the presence of data or of an error.
- The worst case a run can read rises from 64 sources of 64 KiB (4 MiB) to 64 sources of 256 KiB (16 MiB). The bound stays finite and declared.
- The retained line cap admits the installed hook with 326 lines to spare at its largest recent revision. A hook that grows past 2,000 lines is skipped for size again, by lines.
- One closed reason is added, so the reason set grows from eight to nine and every inventory that mirrors it moves. The report's `sources[]` rows move from one aggregate row per source kind to one row per present source plus an absent-kind row, so a consumer that read a row's `path` as a directory now gets a file path.
- Two delivered behaviours move and a delivered refusal is replaced by a disclosure; they are recorded as accepted risks 1 to 3 below.

### Accepted Risks

1. **A delivered exit 0 becomes a total refusal.** A run whose only admitted names are all `unmapped` is delivered as exit 0 with a success envelope and an empty proposal. It becomes `no-mappable-source` at exit 1. Accepted because an exit-0 run that carried no policy read as success. The guard is that the refusal names each admitted source and every unmapped name, so the hand-authoring list is not lost.
2. **A partial `--write` relaxes the predecessor's fail-closed posture.** A committed document can now omit the skipped sources' policy, and the engine will run without it. Accepted because a host whose default hook is a program would otherwise never be able to use `--write` (D5). The only guards are the header naming every skipped source and its reason, exit 1, create-only, and the operator guide; nothing else stands between an operator and an uncompleted document. Revisit trigger 8 fires on the observation of an operator committing a partial document uncompleted while the engine runs without the skipped policy, and the decision is then re-made to refuse `--write` on a partial verdict.
3. **A delivered whole-run refusal becomes a disclosure.** A recognised flag name whose literal is not mappable refused the whole run as `dynamic-value`; it is now an admitted source with the name disclosed `unmapped` and omitted, at exit 0 when another name maps. Accepted because the literal was already admitted by the grammar, so no safety is lost, and only the name is emitted.
4. **A name can be declared statically in one source and dynamically in another.** When the static declaration is in an admitted source and the dynamic one in a skipped source, the name is mapped from the admitted source, and the tool cannot know the skipped file redeclares it, because it stopped at that file's first refused construct. The live shell may then give the name a different value than the proposal shows. The skip disclosure, in the verdict and in a written header, is the only guard: it names the skipped source and the construct class, never the names that source declares. Revisit trigger 9 fires on a live observation.
5. **Selection containment is syntactic.** A symlink inside the declared directory is followed as the operator placed it (D2). Accepted because it is the delivered behaviour of the reader, which follows the installed hook's symlink, and because a symlink the operator placed inside the directory they declared is not a path escape: no `--file` value can create one.

### Pins this change moves

- **The byte bound.** `doc/guides/zai-peak-hours-hook.md:72-74` (a required phrase pinned at `tests/checks/doc-conformance.test.ts:1550`); `doc/spec/nonfunctional.md` ("bounded at 64 sources of 65536 bytes and 2000 lines each", pinned at `:2085`); `tests/structure/provider-contract.test.ts:143`; `tests/structure/provider-policy-adoption-reference.test.ts:1628`; `tests/behaviour/provider-migrate.test.ts:774-790`; `tests/fixtures/provider/contract-inventory.json:200`.
- **The three-flag grammar.** `packages/cli/src/commands/provider.ts:221`; `packages/cli/src/help.ts:1316` and `:1409`; `doc/spec/features/feature-provider-engine.md:220`; `doc/planning/oss-tooling/milestones/m1/commands/provider.md:20` and `:161-176`; `doc/planning/oss-tooling/cli-command-registry.md:146`; `tests/structure/provider-policy-adoption-reference.test.ts:1663-1679`.
- **The whole-run sentence and the exit status.** `doc/guides/provider-conditions-and-parks.md:160-165`; the exit-status paragraph of the M1 provider reference page (`:174-176`).
- **The closed reason set and its size.** `packages/core/src/provider/migrate.ts:24-33`; `tests/behaviour/provider-migrate.test.ts:984-1000`; `tests/structure/provider-policy-adoption-reference.test.ts:1626-1641`.
- **The mapping-stage refusal.** `packages/core/src/provider/migrate.ts:425-435` becomes a disclosure (DEC-11, AC-F1-3).
- The GH-374 evidence artifact is historical record and is not rewritten.

### Unresolved Questions

None remains open. The six questions this record's first draft left to the specification are resolved by specification v1.1, and this record carries the resolutions as contract:

| ID | Question | Resolution | Carried by |
|---|---|---|---|
| UQ-1 | The token for the new reason, and whether the error-table row's remediation hint names it | `no-mappable-source`; the hint is unchanged | DEC-3, D6 |
| UQ-2 | The closed-set reason carried by a named `--file` target that is absent | Skipped `no-source`, read per source; a named path that exists but is not one readable regular file is `unreadable-source` | DEC-9, D2 |
| UQ-3 | How a `--file` value that is not a bare `.sh` basename is classified | The invocation refusal `input.value.rejected`, exit 1, before any filesystem operation; never a lookup | DEC-10, D2 |
| UQ-4 | An admitted source whose names are all `unmapped` | Admitted, because TDR-0061 D3 makes `unmapped` a disclosure; and a run that maps no name is the total refusal `no-mappable-source`, which names every admitted source and every unmapped name (names only, never a value, no count-only summary, no truncation) | DEC-3, D1 |
| UQ-5 | The mapping table's refusal of a recognised flag name whose literal is not mappable | Follows TDR-0061 D3: the source stays admitted, the name is disclosed `unmapped` and omitted, never refused, and the run exits 0 when another name maps | DEC-11, AC-F1-3, D7 |
| UQ-6 | Which reason a skipped source carries when more than one applies | The first failing check in the delivered order: declared byte size, readability, byte length, line count, then the grammar | DEC-8, C-8 |

## Implementation Plan

1. **Contracts.** The report keeps one `sources[]` list whose rows carry a state of `read`, `absent` or `skipped`, with `reason` and `line` on skipped rows; there is no second array. The closed reason set gains `no-mappable-source`; the byte constant moves to 262144. Every inventory that mirrors the contract follows.
2. **Reader.** A per-source outcome in place of a run-level failure; `--file` selection with the bare-basename rule, sorting, deduplication and resolution under the declared directory; the size-first check retained.
3. **Parser and mapper.** A per-source outcome; the grammar unchanged; the mapping-stage non-mappable flag literal becomes an `unmapped` disclosure.
4. **Command.** The three-way verdict; the provider command's `exitProjection` returns `user-validation` for a partial verdict; `--file` in the grammar, the help text, the foreign-flag message and the new value-shape message, emitted as `input.value.rejected` before any filesystem operation.
5. **`--write`.** The header names each skipped source and its reason; a partial verdict writes, a run with no mappable name refuses and creates no target directory.
6. **Error table.** The row is unchanged in identity, category, projection, consequence, summary and hint.
7. **Tests.** The AC1 mixed directory with the dynamic file in first, middle and last position; the all-unmapped arm asserting every admitted source and every unmapped name in the refusal; the non-mappable flag literal asserted as an admitted source with the name in `unmapped` (AC-F1-3); a fixture of the installed hook's shape; a per-reason skip matrix and the reason-precedence order; canary secrets in skip entries across all three verdicts; the `--file` matrix (absent, unreadable, separator, `..`, absolute, no `.sh` suffix, repeated, reordered, a symlink inside the directory); cap edges at 262143, 262144 and 262145 bytes, at 2000 and 2001 lines, and at 64 and 65 selected sources; the exit projection; `--write` on a partial verdict and on none mappable; determinism with reordered flags; every pin named above re-pinned.
8. **Docs.** The provider-engine and result-contract pages; the two operator guides, one stating what to do when a profile is dynamic and how to prove it with `provider simulate`, one stating the hook procedure; the M1 provider reference page's option table and exit status; the command registry.

Rollout is the change itself: the flag, the report members and the constant ship together behind existing tests, and no configuration key enables or disables the behaviour. The risks to guard during implementation are that a skip becomes silent or leaky and that a run which maps nothing loses its by-name list; the skip-matrix, canary and all-unmapped suites are the guard, and they are written before the carrier.

## Verification Criteria

- Metric: sources skipped because another source was refused — Target: 0 — Window: GH-375 CI (the AC1 fixture).
- Metric: verdict rows per selected present source — Target: exactly one — Window: GH-375 CI.
- Metric: a partial verdict — Target: exit 1 with data present; a clean run — Target: exit 0 with at least one mapped name — Window: GH-375 CI.
- Metric: a run that maps no name — Target: `no-mappable-source`, and in the all-unmapped arm every admitted source and every unmapped name named, none truncated, no value — Window: GH-375 CI.
- Metric: canary credential strings in any output, skip entries and refusal summaries included — Target: 0 — Window: GH-375 CI (byte scan).
- Metric: legacy files executed, sourced or word-split — Target: 0 — Window: GH-375 CI (no-execution canary).
- Metric: a fixture of the installed hook's shape refused for size — Target: 0; refused `shell-construct` — Target: 1 — Window: GH-375 CI.
- Metric: filesystem reads or writes caused by a `--file` value that is not a bare `.sh` basename — Target: 0 — Window: GH-375 CI.
- Metric: a 65th selected source read — Target: 0 (skipped `oversized-source` naming the source-count bound) — Window: GH-375 CI.
- Metric: a non-mappable flag literal refused at the mapping stage — Target: 0 (disclosed `unmapped`, source admitted) — Window: GH-375 CI.
- Metric: refusals that emit a proposal or write a file — Target: 0 — Window: GH-375 CI.
- Metric: byte differences between paired runs on identical sources, and on a reordered `--file` set — Target: 0 — Window: GH-375 CI.
- Metric: exit digit literals added outside the projection module — Target: 0 — Window: GH-375 CI.
- Metric: the reference host's legacy directory after the change — Target: 9 skipped, 0 admitted, `no-mappable-source`, nothing written, recorded once as delivery evidence — Window: GH-375 delivery.

## Confidence Rating

**Medium.** The verdict model, the exit carrier and the bound follow delivered precedent, the behaviour on the real inputs is measured rather than assumed, and the two delivered behaviours this record moves are observed rather than inferred. The record's first draft was challenged by the readiness gate and by an independent `@decision-critic` pass, and this revision closes those findings by aligning the record with the final specification and with the observed delivered behaviour, not by adding assurance. The uncertainty is about value, not safety: the ticket's acceptance criteria are met by design, a synthetic mixed directory and a refused hook with a procedure, yet on the only host measured nothing maps, so the change is diagnostic there. Whether other operators hold whole files inside the grammar is not evidenced, and the alternative of retiring the command stays open on that evidence (revisit trigger 7). The decision is shaped so that low usefulness degrades to a complete, honest refusal that still names every unmapped name, never to unsafe behaviour.

## References

- [TDR-0061](TDR-0061-legacy-provider-profile-and-hook-migration.md): the bounded declarative reader, the name-first credential firewall, and the whole-run refusal this record supersedes in scope.
- [TDR-0005](TDR-0005-delivery-result-enum-and-cli-exit-taxonomy.md): exit codes as a projection, and the single module permitted to hold exit literals.
- [ADR-0007](ADR-0007-provider-engine-v1-placement-fail-loud-parks-cost-policy.md): credential-port-only authorization and fail-closed configuration.
- [TDR-0002](TDR-0002-pre-iteration-hook-contract-details.md): the legacy hook contract being retired from the path.
- [TDR-0019](TDR-0019-dispatch-admission-credential-preflight.md): credential preflight and refusal precedent.
- [ODR-0004](ODR-0004-flat-record-set-rename-projects-to-repos.md) DC-5 and [ODR-0007](ODR-0007-mechanical-rename-product-vocabulary.md) §Scoped Supersession: the scoped-supersession form this record follows; [TDR-0082](TDR-0082-seat-model-binding-amends-tdr-0040-c-2.md) applies it to a `negotiable: no` clause.
- Feature specs: [Provider Engine](../spec/features/feature-provider-engine.md), [Configuration Layer](../spec/features/feature-config-layer.md), [Result Contract](../spec/features/feature-result-contract.md).
- Prior evidence: `doc/changes/2026-11/2026-11-20--GH-374--provider-policy-adoption/migration-output.md` and `chg-GH-374-spec.md` in the same folder (the two recorded refusals and the owner disposition of 2026-11-20).
- Change: `doc/changes/2026-12/2026-12-05--GH-375--provider-migration-robustness/`, whose `chg-GH-375-spec.md` v1.1 states the verdict contract (§8.6, Appendix A) and resolves this record's six questions (§14), and whose `readiness-review/readiness-iter-1.md` carries findings 7, 10 and 13 against this record's first draft.
