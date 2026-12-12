---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://www.x.com/juliusz)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/03-schemas.md
---
# 03. Schemas and invariants

Status: **Proposal** (2026-11-28). Governed by `14-review-decisions.md` and by sections 15 to
18; where this file and they disagree, they win.

## The rules for every stored file

- The header is `schemaVersion`, `changeRef`, `revision` and `generatedBy`, with the versions
  `change.contract.v1`, `change.open-items.v1` and `change.handover.v1`. The tool writes the
  last two fields, and `generatedBy` names a command the tool ships (`contract add@0.1.0`).
  No file has a status field: a write that succeeds is committed.
- A typed field holds one statement on one line. Prose lives only in a declared note.
- Identifiers come from the register in `02-artifact-model.md`, and the tool allocates every
  change-local one (`04-cli.md`); a reference that resolves to nothing fails the lint.
  Coverage, state, the add-ons of a flag and the proposed flags are derived and stored nowhere.
- `schemas/contract.schema.json` is the machine-readable schema of the contract (JSON Schema,
  draft 2020-12): required fields, closed enumerations, and no property left undeclared. The
  examples beside it are `contract.yaml`, `open-items.yaml` and `handover.yaml`.

## The contract (`change.contract.v1`)

The header holds `title`; `kind` (`fix`, `feature`, `refactor`, `behavior-change`, `docs`,
`infra`), which the tool proposes from the paths and which selects what is expected on the base
(`16-testing-in-a-change.md`, section 4); an optional `milestone` label, never a link to a
goal graph; and the three optional delivery-facing keys, emitted after `kind`:

| Field | Kind | Rules |
|---|---|---|
| `changeType` | one of the eleven conventional commit types | the `COMMIT_TYPES` vocabulary, never a second list |
| `deliveryRequest.title` | one line, 1 to 100 UTF-16 code units | the pull-request title; its conventional type must equal `changeType` |
| `deliveryRequest.description` | non-empty text, at most 16 384 UTF-16 code units | the pull-request body |
| `squash.commitTitle` | one line, 1 to 100 UTF-16 code units | the landing title, validated through the landing header contract |
| `squash.commitMessage` | non-empty text, at most 16 384 UTF-16 code units | the landing message |

Two dependencies bind in the schema and in the parser: `deliveryRequest` requires `changeType`,
and `squash` requires `deliveryRequest` and both of its members. A creation `contract set`
declares `changeType` and `deliveryRequest` and records `deliveryMetadata: declared`; a contract
created before this change carries no such record, stays valid, and takes the derived defaults.
The two text members are the one declared multi-line field; every other typed field stays on one
line.

### Section 1: `goal`, scope and non-goals

| Field | Kind | Rules |
|---|---|---|
| `goal.statement` | one line | what is true after the change and was not before it |
| `goal.docs` | `none`, or a list of paths | the current-truth documents the change reconciles |
| `goal.scope.in` | list | what the change includes |
| `goal.scope.interfaces` | `id` (`API-<NAME>` or `EVT-<NAME>`, a code-native name; `DM-<nn>`), `surface`, `impact` (`added`, `modified`, `removed`), `contract` | the catalog's case policy: an interface item and an event item are cited by a name, never by a number |
| `goal.nonGoals` | `id` (`NG-`), `statement` | binds like the scope |

### Section 2: `criteria`

| Field | Kind | Rules |
|---|---|---|
| `id`, `type` | `AC-<nn>`; `example`, `property`, `table` | |
| `statement` | one line | an example states its given, when and then, and the expected outcome |
| `vectors` | list of `input`, `expected` | when `type` is `table`, and only then |
| `asserts` | list of `INVAR-` refs | optional; each resolves in the repository's invariants register. Where the repository has none, a criterion asserts none |
| `supersededBy` | an `AC-` ref | written by a revision |

### Section 3: `facts`

| Field | Kind | Rules |
|---|---|---|
| `id`, `statement` | `VFACT-<nn>`; one line | a fact of the diagnosis |
| `check.kind` | `read`, `command`, `version` | how it was checked |
| `check.target` | a path with an anchor (`path#symbol`), an argument vector, or a version | the preflight confirms that it exists or runs |
| `check.observed` | one line | what was seen |

### Section 4: `decisions`

| Field | Kind | Rules |
|---|---|---|
| `taken[].id`, `.question`, `.choice` | `DEC-<nn>`; one line each | |
| `taken[].why` | one line | the purpose; served to the PM |
| `taken[].consequences` | list, at least one | |
| `taken[].alternatives` | list of `id` (`ALT-<nn>`), `option`, `whyNot` | optional; only a rejected alternative that changes how the change is delivered |
| `taken[].record`, `.status` | a decision record identifier, optional; `accepted` or `superseded` | a decision that outlives the change links its record |
| `openQuestions[].id`, `.question`, `.default`, `.answer` | `OQ-<nn>`; one line each | the default applies when nobody answers; `answer` is optional |

### Section 5: `proofs`

An obligation links a criterion to its proof. A test reference alone is not a proof.

| Field | Kind | Rules |
|---|---|---|
| `obligations[].id`, `.criterion` | `PROOF-<nn>`; an `AC-` ref | the criterion proved |
| `.establishes` | one line | what this proof establishes for the criterion |
| `.observable` | one line | what is watched: a return value, a file, an exit code, an output stream, a rendered page |
| `.predicate` | one line | the condition on the observable that must hold |
| `.method` | `test`, `command`, `battery`, `rehearsal`, `rendered` | a native test by its `TC-` reference; a command with its expected output; a listed set of inputs or faults with one recorded result per item (the CI job battery, a mutation battery); a scripted scenario run to a command (a hostile run, a concurrency rehearsal, a consumer check, a check of the integration branch); a rendered artifact compared with an expected form |
| `.notProven` | one line | what the proof leaves out |
| `.test` | a `TC-` ref | with `method: test` |
| `.command` | `argv`, `cwd`, `expect` (`exit`, optional `output`), `origin` (`tracker`, `author`, `tool`), `mirrors` (optional) | with every other method; run under the command policy (`04-cli.md`). `mirrors` is the CI job the command mirrors, and every verify command names it |
| `.expectedOnBase`, `.requiredForMerge` | `red`, `green`; boolean | what is expected on the base: `green` marks a guard, which needs an added case |
| `.addedBy` | a flag | optional; set when the obligation is the add-on of a flag |
| `tests[].id`, `.path`, `.case`, `.suiteId` | the identifier of the test in its suite, cited verbatim (`TC-<FEATURE>-<nnn>`), or else a change-local `TC-<nn>` the tool allocates; a test file; one line; a suite identifier, optional | the file is existing or planned; `case` is the name or the selector of the case. A test that already has an identifier is never minted again. A test minted change-local takes its suite's name when it lands, and `suiteId` records the mapping (decision 47) |

### Section 6: `work`

| Field | Kind | Rules |
|---|---|---|
| `phases[].id`, `.title` | `PH-<nn>`; a verb phrase with an object | the title is also the commit subject; a noun phrase fails the lint |
| `.goal`, `.criteria` | one line; `AC-` refs, at least one | what the phase is for, and what it makes true |
| `.paths` | `path`, `access` (`read`, `write`), and for a write `edit` (`add`, `modify`, `delete`); `generated` (boolean, optional) | a file, a folder or a glob; at least one write. A generated file or a lockfile is declared `generated: true` and serializes by default (`07-parallelism.md`) |
| `.steps` | `id` (`PH-<nn>-S<nn>`), `action` (imperative, one line), `paths`, `verify`, `cites` (optional) | each step has its paths and its verify command; a remediation step cites the findings it resolves, `RFIND-<nn>` among its identifiers |
| `.verify` | commands, at least one | |
| `.dependsOn` | `PH-` refs | the graph is acyclic |
| `.leases`, `.weightClass`, `.doneArtifacts` | a list; `standard`, `heavy` or a declared class; the typed artifacts a phase must produce | optional scheduler fields, unchanged in name and meaning from the plan of today (Q52): designed inputs of `DeliveryTier` and `LaneLease` (`../primitive-catalogue.md`) |
| `.handover.required`, `.handover.nextInputs` | boolean; a list | required when the next phase runs in a fresh session |
| `.contextFor` | by role: `include`, `exclude` | optional, and outside the first slices (decision 56); the tool's mandatory set for a role cannot be excluded (`05-context-bundles.md`) |
| `.executor` | `coder`, `doc-syncer`, `acceptance-author` | optional; `coder` when absent, the default. Only a role with a bundle contract (`05-context-bundles.md`) |

### Section 7: `flags`, and the notes

| Field | Kind | Rules |
|---|---|---|
| `flags.active` | the eight flags (`15-classification-and-rounds.md`, part 2) | proposed by the tool, confirmed by the PM |
| `flags.removed` | `flag`, `reason` | a proposal removed at intake: by the PM with a verified fact, or by the owner for four flags (`15-classification-and-rounds.md`, part 2) |
| `flags.risks` | `id` (`RSK-<nn>`), `statement`, `mitigation` | |
| `notes` | `name`, `readBy` (roles) or `archived: true`, `text` | at most three; one of `readBy` and `archived`; about 120 words is a guide that warns |

Invariants, which the lint enforces:

- Every criterion has at least one obligation, and every obligation names its observable and
  its predicate.
- Every obligation resolves to a test reference or to a command the policy allows.
- Every phase has a criterion, a write path and a verify command. Every step has paths and a
  verify command. A flag is active or removed, never both. Every reference resolves.
- The watchlist of an obligation is computed by the tool (`16-testing-in-a-change.md`, section 6).
- A write to `proofs` is accepted only from the author (`04-cli.md`).

## Typed open items (`change.open-items.v1`)

Each list composes one primitive of `../primitive-catalogue.md`: a blocker is an
`AttentionState` (`blocked`), a decision to take is a `DecisionItem`, and a question and an
owner gate are an `Ask`, in its two kinds.

| List | Fields | Written by |
|---|---|---|
| `blockers` | `ref`, `text`, `owner`, `due` (a `PH-` ref), `raisedAt` | `blockers add`, `blockers clear` |
| `questions` | `ref`, `text`, `owner`, `oq` (optional), `askedAt`, `expires`, `answer`, `answeredAt`; a question carries `default`, an owner gate carries none | `blockers publish`, `blockers answer` |
| `decisions` | `ref`, `text`, `owner`, `cites` (optional), `due`, `raisedAt` | `decisions add`, `decisions close` |

Invariants:

- A question carries a default, and the default applies when the question expires. An owner
  gate carries none: it blocks until the owner signs, and the signature is recorded as an
  event. A secret, a deletion, or a CI workflow or a test configuration on the watchlist of an
  obligation is an owner gate (decision 61).
- There is no list of next actions: what to do next is `workflow next`, and a note to act on
  is a decision or a question.
- The tool numbers `ref` inside the file; it is not a catalog identifier. The file holds open
  items only: a closed item leaves it, and the commit that removed it is the record. `cites`
  and `oq` resolve in the contract.
- State is never written here: the tool folds it from the event log for `brief change`.

## Handovers (`change.handover.v1`)

| Field | Written by | Holds |
|---|---|---|
| `phase` | the tool | a `PH-` ref; one entry per phase |
| `done` | the tool drafts, the coder confirms | what is true after the phase |
| `deviations` | the tool drafts, the coder confirms | what differs from the work section, and why |
| `openRisks` | the tool drafts, the coder confirms | what the next phase must watch |
| `nextInputs` | the tool drafts, the coder confirms | the interfaces, files or decisions the next phase consumes |
| `evidence` | the tool only | references: `kind`, `digest`, `bytes`, `runId` and a one-line `summary` |

- Three items per field are the skeleton of the draft, not a quota. The coder keeps only what
  the next phase needs and what the contract does not state.
- An entry is at most 1 KB. Timings and evidence bodies do not travel in it. An entry is
  required when the next phase runs in a fresh session: the last `step done` of a phase
  refuses without it.

## Event kinds

The event log is the capsule's `events.jsonl`, in the envelope `delivery.capsule.event.v3`. Every event
carries a `runId`, which joins it to the command run that wrote it, and an `eventKey`,
`<changeRef>/<kind>/<n>`, where `n` is the event's sequence in the log. Nothing is added inside a
version: a new kind is a version bump of the envelope. The fold reads the ten kinds below
(Q51, answered: decision 71); the cost record has its own store. Gating and privacy:
`15-classification-and-rounds.md`, part 7.

| Kind | Store | Appended through | Payload |
|---|---|---|---|
| `capsule.opened` | the event log | the tool, as the first event | `contractVersion`, `workItemRef` |
| `commit.landed` | the event log | the `commit` primitive | `commitSha`, `parentSha`, `messageSource`, `changeRef` |
| `change.classified` | the event log | `contract classify`: a flag confirmed at intake, removed by the owner's answer, or added by the review | `proposed`, `confirmed`, `removed` (flags), the reason with its `VFACT-`, `kind`, `shape`, `tripwire` |
| `contract.written` | the event log | `contract set`, `contract add`, `contract revise`, and each operation of `state apply` | `revision`, `sections`, `reason`, `through` (the command) |
| `phase.transition` | the event log | the tool, when a guard passes; `workflow reopen` | `phaseId` (the state), `operation` (`complete`, `reopen`), `outcome`; `reason` (a `RFIND-` ref) on a reopen |
| `step.done` | the event log | `step done` | `step`, `phase`, `role`, `session`, `evidence` (references), `handover` |
| `review.finding` | the event log | `review finding add`, `resolve`, `accept`, `withdraw`; the lint and the preflight | the finding record, below |
| `gate.run` | the event log | `obligation run`, `obligation mutate`, `preflight`, `lint change`, the gates | `subject`, `leg` (`base`, `candidate`, `mutant`), `tree`, `command`, `status`, `counts`, `redKind`, `durationMs`, `environment`, `evidence` (a reference), `waiver` (`reason`, `expiresAt`, `approvedBy`) |
| `round.decision` | the event log | `review verdict`; `review rounds allowed --allow` | `reader`, `round`, `materialFindings`, `largeChange`, `ceiling`, `allowed`, `escalation`, `verdict` (`pass`, `fail`, from `review verdict`); for a raised ceiling `allowedBy`, `reason` |
| `cost.record` | the repository's `measurement-baseline.yaml`, one row per change; never the capsule | `closeout` | the four figures (tokens per phase, tokens per gate, catches per gate, rounds per gate) as `MET-` rows with `INS-` slices; per role and per phase: `sessions`, `inputTokens`, `outputTokens`, `cacheTokens`, `minutes`; per seat: the harness instance and the model class; per gate: `rounds`, `findings` by category and materiality. Aggregates only |

A classification raises no revision. `contract classify` writes the `flags` section, a projection of the
`change.classified` events as the identifier index is a projection of the identifiers (decision 48); the
revision counts the writes of the other sections. `contract show --since-revision <n>` lists the sections
written since that revision and the classifications recorded after it (Q51, answered: decision 71).

A content revision alone cannot see a concurrent flag change, because a classification raises none.
Every write that affects state, classification included, therefore carries the state generation beside
the content revision, under the per-change lock and the idempotency key (`04-cli.md`, the write
transaction). A verdict names the state generation and the content hash it read; evidence older than
either is `STALE`, never read as fresh.

- `environment` is a fingerprint of the image and the toolchain: a run recorded for another
  environment is `STALE`. The role that raised a ceiling is `allowedBy`; `raisedBy` is the
  raiser of a finding and of nothing else.
- An append that carries state (`step.done`, `review.finding`, `round.decision`,
  `phase.transition`, `contract.written`, `change.classified`) is gating: if it fails, the
  command fails and nothing is written. Any other append is recorded as refused.
- Token figures never enter the capsule. Live cost is a join of the harness telemetry by
  `runId` to the phase and the gate (`../harness-telemetry.md`), read by `spend change`; a
  telemetry field is added only where the join cannot answer. One row per change reaches the
  measurement log at closeout.
- `status` and `redKind` follow `16-testing-in-a-change.md`, section 3: only a failed assertion
  is a red. A missing symbol, an unresolved import and a harness error are recorded as their kind.
- A payload carries identifiers, references, counts, verdicts and one-line summaries: no
  transcript, diff, prompt, tool output or credential.

The finding record:

| Field | Kind | Rules |
|---|---|---|
| `id` | `RFIND-<nn>` | the tool alone allocates it, in the event log |
| `category` | `design`, `contract`, `security`, `data`, `code`, `coverage`, `fact`, `environment`, `format`, `process` | |
| `materiality` | `material`, `useful`, `cosmetic` | the judgment of the role that raised it; a material finding earns a round and a finding without a materiality never does |
| `nonMaterialReason` | one line | required when the category is `design`, `contract`, `security` or `data` and the materiality is not `material`: what would have to be true for it to be material |
| `path`, `line` | a repository path, optional: a finding on the contract may have none; a line, optional | |
| `round` | integer from 1 | the round of the role that raised it; required for a reader (`pre-code-reader`, `reviewer`, `coder`), absent on a mechanical finding |
| `raisedBy` | `pre-code-reader`, `reviewer`, `coder`, `lint`, `preflight` | the coder reads first in the light shape |
| `summary` | one line | |
| `cites`, `ticket` | identifiers, `RFIND-<nn>` among them; a locator in the ticket | optional |
| `status` | `raised`, `resolved`, `closed`, `withdrawn`, `accepted` | a later event with the same `id`; the life cycle is in `15-classification-and-rounds.md`, part 6 |
| `addressed` | `by` (a role, required), `step` (a step identifier), `note` (one line) | present when the status is `resolved` or `closed`: the fixer's claim of what addresses the finding. `review finding resolve --step` names the step; without one, a note says it |
| `acceptance` | `by` (`pm` or `ceo`, required), `reason` (one line, required), `expires` (a date) | present when the status is `accepted`; a material finding is accepted only by the CEO |
| `checkableBy` | `lint`, `reader` | who can confirm the fix: the lint for a mechanical finding, a reader for any other |

A finding the lint or the preflight mints is mechanical: it has no materiality and no round,
so it never earns one. It blocks until closed, and a recorded run after the fix closes it.

## Persisted content

| Rule | Statement |
|---|---|
| YAML 1.2 core | No tags, anchors, aliases or merge keys. `true` and `false` are the booleans and nothing else resolves to one |
| Duplicate keys | The parser rejects them; the last value never wins |
| Byte cap | The contract 256 KiB, the open items 32 KiB, the handovers 64 KiB (numbers are a proposal). A file over its cap is refused, never truncated |
| One serialization | The canonical emission below |
| One parser | One pinned parser version reads every stored file, in the CLI and in CI; CI refuses another |
| Secret scan | Every persisted string, keys and values, note prose and summaries included. A hit refuses the write with `change.secret.detected` and names the field; the value is never echoed |

## Canonical emission

| Aspect | Rule |
|---|---|
| Key order | The order of the field tables in this file, at every level |
| Indent and lists | Two spaces; every list in block style, one item per line; never a flow list |
| Scalars | Plain by default; double quotes only when a scalar would read as another type or starts with a special character; never single quotes; prose as a literal block (`\|-`) |
| Width and endings | A block wraps at 100 columns; a one-line field stays on one line; LF endings; one newline at the end |
| Comments | None |

The tool parses a stored file and emits it again. Equal bytes: the file is as the tool wrote
it. Different bytes: a hand edit (`change.canonical.diverges`), for `state repair`.

## Lint steps and error codes

`jaiship lint change <ref>` runs these steps in order and stops at the first that fails:

1. Parse and schema: YAML 1.2 core, duplicate keys, the byte cap, the pinned parser, then
   `contract.schema.json` and the tables above for the two other files.
2. Identifiers: a registered prefix and the grammar of the catalog, two digits in every
   change-local space, each minted once and never reused, every reference resolved
   (`15-classification-and-rounds.md`, section 10).
3. The proof join: every criterion has an obligation; every obligation names its observable and
   its predicate and resolves to a test or an allowed command; every phase title is a verb
   phrase with an object; at most three notes, each with a reader or archived.
4. Paths: every declared path exists or is declared `add`; none is outside the scope or
   protected. A path in the diff that the work section did not declare is recorded as
   `change.paths.undeclared`, a warning and a learning signal, never a gate (decision 6 of
   part 4). The map and the protected list are read from the merge base.
5. Commands: every cited command is on the allowlist, has a working directory inside the
   worktree and carries its origin. A verify command names the CI job it mirrors. A command
   from the tracker names a known gate or an existing test path.
6. Secrets: every persisted string.
7. Shape: the flags and the tripwire are recomputed from the contract's paths. A new flag or a
   crossed tripwire is an escalation the tool records and the PM confirms. It is not an error.
8. Provenance: the file re-emits byte for byte, and the commit that wrote it carries the trailer.
9. Measures, as warnings that never fail: duplicate line share, free-text words per criterion,
   the warning line of the shape, a note over its guide.

| Code | Meaning |
|---|---|
| `change.schema.invalid` | a file does not parse, misses a required field, or carries an undeclared field |
| `change.ref.unresolved` | a reference resolves to nothing |
| `change.id.duplicate` | an identifier is minted twice, or a number is reused |
| `change.coverage.missing` | a criterion has no obligation; a phase or a step has no path or no verify command |
| `change.obligation.unpinned` | a criterion's obligation names no observable or no predicate |
| `change.phase.title.invalid` | a phase title is not a verb phrase with an object |
| `change.paths.out-of-scope` | the diff touches a path outside the change's scope. (`change.paths.undeclared` is a warning, step 4.) |
| `change.paths.unmodified` | a declared write path is unchanged |
| `change.map.protected` | the diff touches the surface map or another protected path, and the change lacks the `protected-path` flag or the owner's sign-off |
| `change.map.narrowed` | the diff narrows a pattern of the surface map |
| `change.command.not-allowed` | a cited command is not on the allowlist, or comes from the tracker and names no known gate or existing test path |
| `change.secret.detected` | a persisted string holds a secret; the error names the field |
| `change.provenance.missing` | a commit touched a stored file without the tool trailer, or `generatedBy` is absent or names no command |
| `change.canonical.diverges` | a stored file does not re-emit byte for byte: it was edited by hand |
| `change.budget.exceeded` | a file is over its byte cap, or a handover entry is over 1 KB |

The write transaction raises its own codes, among them `change.revision.stale` (a stale
revision) and `change.lock.busy` (a locked change). They are listed in `04-cli.md`.
