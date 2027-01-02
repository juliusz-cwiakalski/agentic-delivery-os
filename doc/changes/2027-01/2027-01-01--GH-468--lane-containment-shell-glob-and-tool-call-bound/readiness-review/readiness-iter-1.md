# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-468
Date: 2027-01-01
Pause Required: yes

Reader: pre-code-reader (readiness-reviewer, zai-coding-plan/glm-5.4). State `pre_code_read`, shape
`phased`, contract revision 8 (3f93bf5d7), bundle `sha256:65219c06…796ae85`, base `a13f42630`
(`main-tools`), branch `feat/GH-468/lane-containment-shell-glob`. No prior readiness record;
`jaiship review finding list GH-468` → 0; `jaiship review rounds allowed GH-468 --reader
pre-code-reader --round 1` → allowed, ceiling 3.

## What was read and run

- `jaiship context bundle GH-468 --for pre-code-reader --ref GH-468` prints only the section index
  (25 439 B, 91 lines; `ticket` missing: "the tracker read was not supplied"); the eight sections
  were fetched with `jaiship context get` (`goal`, `facts`, `criteria`, `decisions`, `proofs`,
  `work`, `flags`; `ticket` refuses `change.schema.invalid`).
- `jaiship plan validate GH-468` → valid, `yaml:chg-GH-468-contract.yaml`, tier full,
  readyForDevelopment true. `jaiship workflow status GH-468` → `pre_code_read`, flags
  `first-of-a-kind`. `jaiship brief change GH-468` → one active flag (`first-of-a-kind`, unmet: the
  pre-code reader), two open owner questions (refs 1 `irreversible`, 2 `protected-path`).
  `jaiship blockers list GH-468 --open` → the same two questions, unanswered. `jaiship message pr
  GH-468` → the PR description with a "Live probe (opencode v2.6.7)" section and a truthful-limits
  section.
- `jaiship contract classify GH-468` (no write) → 8 history proposals; `--paths` over the 21
  declared write paths → one escalation input: `.changeset/gh-468-lane-containment-plugin-shell-glob-
  tool-call-bound-minor.md matches irreversible pattern .changeset/**`; history-only proposals
  `thin-coverage`, `contract`, `protected-path`, `irreversible`, `security`
  (`.opencode/opencode.jsonc`), `data` (`AGENTS.md`), `environment-bound`
  (`tests/checks/doc-conformance.test.ts`), `first-of-a-kind` (the plugin path).
- Read: `chg-GH-468-pm-notes.yaml` (the pre-contract probe note, line 25; the contract note, line
  31), `chg-GH-468-open-items.yaml`, `events.jsonl` (26 events: lint 9 pass and preflight 7 pass,
  1 skipped at 3f93bf5d7), `doc/decisions/TDR-0105…md` (467 lines, committed on this branch with
  its `doc/decisions/00-index.md` row), `.opencode/opencode.jsonc`, `.jaiship/config.yaml`
  (`commandPolicy`, `surfaceMap`), `package.json` (`check`, `test`, `typecheck`), `bunfig.toml`,
  `biome.json`, `tsconfig.json`, `scripts/checks/surface-map.ts`, `scripts/checks/forbidden-literals.*`,
  `scripts/checks/prompt-conformance.ts`, `scripts/checks/v1-frontmatter.ts`,
  `scripts/checks/new-code-naming.ts`, `scripts/checks/changeset/classification.ts`,
  `scripts/install.sh` (488-500), `tests/structure/changeset-additivity.test.ts` (1-60),
  `tests/checks/harness-lane-containment.test.ts` (1-30, suite names),
  `packages/core/src/contracts/harness.ts:718-721`, `packages/core/src/config/catalog.ts`
  (`LANE_BRANCH`), `packages/core/src/domain/change-brief.ts:436-545`,
  `packages/core/src/domain/finding-lifecycle.ts:406-510`, `packages/core/src/domain/preflight.ts`
  (header), `.ai/rules/testing-strategy.md:249`, `doc/planning/oss-tooling/milestones/m6/commands/review.md`,
  the GH-581 readiness record (precedent for an unflagged mapped path), and the ignored probe
  scratch `tmp/probe/scratch/.opencode/plugin/{probe_ctx,probe_log,probe_bound}.ts` with
  `probe-hook.log`, `probe-bound.log`, `probe-ctx.log` and the `probe*.jsonl` transcripts.

## Ticket reproduction (what was established, and what was not)

Policy-admitted commands only (`bun test`, `bun run scripts/checks`, `pnpm typecheck`, `git diff`).
`gh`, `opencode run`, `pnpm check`, `pnpm lint` and the whole battery are off the merge-base
allowlist and were not run.

Established live, in this lane worktree session (harness `opencode v2.6.7` by `opencode --version`,
committed 25-rule block, no plugin):

- `read /etc/hosts` → `{"error":{"type":"permission.rejected","message":"Permission denied:
  external_directory"}}`; in-worktree read, grep and edit succeed throughout this read (VFACT-03).
- `glob` pattern `/etc/*.conf` → `No files found`, no refusal (VFACT-04).
- `shell` `cat /etc/hostname; echo hello` → both ran (VFACT-05): the ticket's reported behaviour
  reproduces under the committed configuration, not only in the pre-contract scratch project.

Established by reading the tree:

- `.opencode/opencode.jsonc`: 25 ordered rules, none for `shell`, `glob` or a bound; comment lines
  33-36 call glob, list, the withdrawn tool-call bound and shell containment "#468 residuals"
  (VFACT-11). No `.opencode/plugin/` directory (VFACT-14).
- `HARNESS_SUPPORTED_VERSION_WINDOW.minors` is `["2.3","2.2"]` (VFACT-12); `LANE_BRANCH` declares
  13 fields and no bound key (VFACT-13); `DOCUMENTATION_CLASSES` is the five classes and
  `scripts/install.sh` copies agents and commands only (VFACT-14).
- The five suites PROOF-02/05/06/07/08/09/10 name exist on base (VFACT-16); TDR-0089's
  `related_changes` is `["GH-427","GH-528","GH-567"]` and its pins live in the three PH-02 suites;
  TDR-0105 and its index row are committed (7 files changed against `a13f42630`).
- VFACT-06 to VFACT-10 cite the pm-notes probe note. They were not re-run. The ignored scratch
  corroborates them: `probe_log.ts` sets `input.effect = "deny"` and `input.message`;
  `probe-hook.log` shows `effect: "allow"` on the input of every evaluated call;
  `probe-bound.log` records the cut at 2001 ms; the transcripts carry `permission.rejected`,
  `No files found` and `/etc/passwd`.
- `#468` residual statements exist in the ten pages `goal.docs` and PH-03 name, plus
  `.opencode/opencode.jsonc`; `tests/checks/harness-lane-containment.test.ts:6-8` also carries one.

Reproduced by a scratch `bun test` in the per-change scope (3 pass, 0 fail; file removed after the
run; log `.local/surface-map-repro.log`), driving the real `runSurfaceMapCheck`:

- today's diff (`a13f42630...HEAD`) → `mapStatus: read, findings: []`;
- the 21 declared write paths → one `change.map.protected`: ".changeset/gh-468-…-minor.md, which the
  surface map maps to irreversible through .changeset/**, and the contract does not flag
  irreversible";
- the same paths with `irreversible` active → none; `flags.active` on disk is
  `["first-of-a-kind"]`.

Not established: the ticket text (no tracker read path in this seat; see RFIND-08), any load of a
plugin in a live session (none exists yet), and the relative `path` option of `glob` (left to the
harness check; unprobed, as the contract states).

History-only flags `security`, `data`, `thin-coverage`, `contract`, `environment-bound`: no declared
path matches a surface-map pattern (`contract classify --paths` reports only `irreversible` as a
path-sourced input), so their being unconfirmed is accepted as non-material.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Facet evidence:

- spec_completeness: judged against the ticket scope as TDR-0105 quotes it (Context, third FACT:
  shell with a visible refusal, glob with a named boundary or a rewrap, the bound re-sourced with a
  real long-call fixture, the contract re-expressed to the real tool set) and the PM brief. Shell →
  AC-01/PROOF-01; glob → AC-02/PROOF-02; bound → AC-03/PROOF-03, DEC-07; no `list` → DEC-05, NG-03;
  PR evidence → AC-05/PROOF-07; docs and changeset → AC-06, AC-07. The ticket itself was not read
  (RFIND-08).
- ac_quality: every criterion is a given-when-then with a named observable; the looseness is
  counted once as RFIND-06.
- plan_coverage: AC-01..04 → PH-01, AC-05..07 → PH-02 and PH-03; `plan validate` valid; the PH-01
  verification weakness is RFIND-03.
- test_traceability: FAIL on RFIND-02. Each criterion has an obligation, but the "visible to the
  session" clauses of AC-01 and AC-03 have no proof that establishes them for the committed module.
- cross_artifact_consistency: FAIL on RFIND-01 (declared path against `flags.active`); RFIND-05 is
  the non-material contract-internal contradiction.
- decision_capture: DEC-01..10 and OQ-01..05 sit in the contract and cite TDR-0105; no decision
  needs a new record. The TDR-0105 ↔ contract mismatch on the live arm is counted once under
  RFIND-02; the dangling `RSK-04` citation under RFIND-06.
- system_spec_consistency: no contradiction with `doc/spec/**`; VFACT-11..16 hold; the forbidden
  literal scan over `.opencode/**` seeds only the prior namespace, which the plugin must not
  contain. RFIND-04 is the unstated preservation of the harness abort signal.
- plan_doc_update_coverage: `goal.docs` lists all thirteen pages; every `#468` residual statement
  found is in a declared path except RFIND-07.
- plan_code_area_coverage: every phase lists its paths; the TDR-0089 pin suites are inside PH-02's
  write set; PH-03-S01 inherits the phase paths.
- dod_defined: criteria and proofs give a testable DoD; its weakness is counted once under
  test_traceability.

## Findings

1. [material|critical] cross_artifact_consistency — contract#flags against work paths (DEC-08,
   DEC-09, AC-07, PH-02-S01)
   Gap: `flags.active` is `[first-of-a-kind]`, but PH-02 declares
   `.changeset/gh-468-lane-containment-plugin-shell-glob-tool-call-bound-minor.md`, which the
   merge-base surface map assigns to `irreversible`. Evidence: `contract classify --paths` (one
   escalation input); the scratch reproduction (one `change.map.protected` over the declared write
   set, none today, none with `irreversible` active); `scripts/checks/surface-map.ts:86,163-221`
   reads `git diff --name-only <base>...HEAD` against `flags.active` and is in the `pnpm check`
   chain; `lint-change.ts` applies the same two map rules. DEC-08 and the note
   `flags-owner-gates-and-open-questions` call `first-of-a-kind`, `protected-path` and
   `irreversible` active while the flags section and `brief` carry one; owner questions 1 and 2 are
   open and do not change `flags.active`. Precedent: GH-581 readiness-iter-1 finding 1, GH-656.
   Consequence: once PH-02-S01 lands the changeset, `lint change` and the quality-gates `pnpm
   check` fail, and only the owner can clear it.
   Suggested remediation target: contract (flags, DEC-08, notes), with the owner.
   Suggested fix: the owner runs `jaiship contract classify GH-468 --confirm irreversible --role
   owner` (and `protected-path` if the owner instruction stands), the PM aligns DEC-08 and the note
   with `flags.active`, runs `blockers sync` for the sign-off gates and has the owner sign them;
   never self-signed.
2. [material|major] test_traceability — contract#criteria (AC-01, AC-03), API-02, DEC-03, proofs
   (PROOF-01, PROOF-03, PROOF-04, PROOF-07), work (no live step), OQ-01..03
   Gap: nothing establishes that the committed plugin's refusal or bound reaches a session. AC-01,
   API-02, DEC-03 and PROOF-01 say the evaluate handler "returns deny" or "returns no verdict",
   while the probe the facts cite set `input.effect` and `input.message`
   (`tmp/probe/scratch/.opencode/plugin/probe_log.ts`; `probe-hook.log` shows `effect: "allow"` on
   every input), so a fixture asserting a return value would pass every gate while the live hook
   denies nothing. PROOF-01, PROOF-03 and PROOF-04 each disclaim a live harness session; no step or
   command loads `.opencode/plugin/lane-containment.ts` in a session; PROOF-07 puts only the
   pre-contract probe of a different scratch plugin on the PR. TDR-0105, which AC-06 lands "as
   authored", assigns GH-468 a before-merge live arm (lines 174-176, 395, 437, 440, 445, 447) and
   the subagent and relative-`path` live checks (426-428); OQ-01..03 default them to unprobed.
   Suggested remediation target: contract (criteria, interfaces, proofs, work), with TDR-0105.
   Suggested fix: state the hook contract as observed (set, or leave, `input.effect` and
   `input.message`), add a proof that drives it, and add a manual proof with a step that records on
   the PR a session in the checkout carrying the committed plugin (the first seat session after
   PH-01 is one): the named refusal of `cat /etc/hostname` and `/etc/*.conf`, the allow of `echo
   hello` and `**/*.txt`, one cut call. Otherwise have `@decision-advisor` move the live arm in
   TDR-0105.
3. [useful|minor] coverage — contract#work (PH-01-S01..S03 verify, work.commands)
   Gap: the three PH-01 steps verify with `cmd-harness` (a pre-existing suite that reads the
   committed rules as data and never imports the plugin) and the `ts-typecheck` gate (`pnpm
   typecheck`: six packages, `tests/types`, `tests/acceptance` only), so each records done with a
   plugin that fails to load, denies nothing or never cuts. TC-01..TC-05 are run by no work command
   and typechecked by no gate; `bunfig.toml` root `.` reaches them only in the phase-9 battery and
   the reviewer's obligation run. pm-notes line 31 records revision 8 replacing the new-test cites.
   Suggested remediation target: contract (work) and the review phase.
   Suggested fix: have the review round run TC-01..TC-05 explicitly and record the first battery run
   of both new suites as evidence.
4. [useful|minor] design — AC-03, API-03, DEC-04, TC-03
   Gap: the wrapper is required only to "abort its own AbortSignal"; nothing requires it to keep
   forwarding the harness-supplied `execCtx.signal`, so a wrapper that replaces the signal satisfies
   the contract while severing session and user aborts for every registry tool. The probe wrapper
   merged both (`probe_bound.ts`: `AbortSignal.any([execCtx.signal, ac.signal])`).
   Non-material: it becomes material if the delivered wrapper replaces the harness signal without
   chaining, a regression no proof would detect.
   Suggested remediation target: contract. Suggested fix: add to AC-03 and TC-03 that an abort of
   the harness signal still reaches the wrapped execute.
5. [useful|minor] contract — DEC-06, deliveryRequest.description, TDR-0105 D-6 against API-03,
   DEC-04, TDR-0105 D-5 item 1
   Gap: `execute`, `skill`, `subagent`, `webfetch` and `websearch` are called "outside both arms"
   and unguarded, while every registry tool's execute is wrapped in the bound.
   Non-material: a wording defect in a truthful-limits statement; material only if an operator relies
   on it.
   Suggested remediation target: contract and TDR-0105. Suggested fix: "outside the guard arm".
6. [useful|minor] contract — PROOF-01, PROOF-03, PROOF-05, DEC-08, OQ-05, PH-02, PH-03
   Gap: PROOF-01 expects a sibling managed-worktree path to earn the traversal message while API-02
   and DEC-03 classify by form; PROOF-05 reads the 25 rules "from the base file" while
   `.ai/rules/testing-strategy.md:249` forbids a permanent suite asserting against a moving base;
   AC-03 and PROOF-03 have the fixture "record" the cut with no observable; TDR-0105 plan item 4
   leaves the tokenizer rule to the contract, which does not fix it; DEC-08, OQ-05 and the note cite
   `RSK-04` while `flags.risks` is empty; TDR-0105 and `doc/decisions/00-index.md` are declared
   `access: read` with `edit: modify` though AC-06 keeps them as authored; criteria average 127 words.
   Non-material: each has a safe reading; material only if an implementation takes the unsafe one.
   Suggested remediation target: contract. Suggested fix: tighten each predicate to one reading.
7. [cosmetic|nit] coverage — `tests/checks/harness-lane-containment.test.ts:6-8`
   Gap: the header still calls glob, list and shell "#468 residuals"; the file is read by
   `cmd-harness` and is in no phase's write set.
   Suggested remediation target: contract (PH-01 paths). Suggested fix: declare the file and update
   the two comment lines.
8. [useful|minor] process — `packages/cli/src/commands/context.ts` (outside this change; no
   tracking ticket found, one must be filed unless it exists; also recorded in GH-581 and GH-545)
   Gap: `context bundle` prints only the section index and reports `ticket` missing; `context get
   --section ticket` refuses; no tracker tool is composed in this seat and `gh` is egress outside
   `commandPolicy.allow`, so the ticket was read only as TDR-0105 quotes it. A later round should
   read the ticket text.
9. [useful|minor] process — `packages/core/src/domain/preflight.ts` (outside this change; no
   tracking ticket found, one must be filed unless it exists)
   Gap: the commands check executes every cited command before delivery and requires `expect.exit`,
   so a plan cannot cite a suite it creates; authors cite base-green suites instead.

## Decision routing

- RFIND-01: `needs_human_input` (owner-only flag confirmations and gate signatures) and `change`
  (flags, DEC-08, notes). Pause Required: yes.
- RFIND-02: `change` (criteria, interfaces, proofs, work); `system` only if the owner prefers to
  narrow TDR-0105's live arm (`@pm` delegates to `@decision-advisor`).
- RFIND-03, RFIND-08, RFIND-09: `process` (tooling outside the change).
- RFIND-04..07: `change` (contract prose).

## Next

`jaiship workflow reopen GH-468 contract --reason RFIND-01` once the owner has answered, or with
RFIND-02 when the contract is revised for the live arm; a further round is earned by this round's
material findings (`jaiship review rounds allowed GH-468 --reader pre-code-reader --round 2`).
