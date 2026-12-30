---
ados_distribution: redistributable
---
# `contract` — the change-contract family

`contract` is the command family for the one change artifact: the tool-written
`chg-<ref>-contract.yaml` under `change.contract.v1`. The family gives the
contract author a typed write path, gives every role a typed read, and gives the
PM a classification that writes only the `flags` section.

Every write runs the delivered typed-write transaction: resolve, the per-change
lock, the idempotency receipt, the committed-blob comparison, the expected
revision and generation, the role, whole-file validation, the canonical rename,
one declared event, stage-only-the-written-file and the delivered `commit`
primitive. A refusal writes zero bytes and appends no event.

## Help and version

```text
jaiship contract --help
jaiship --version
```

## Grammar

```text
jaiship contract set <ref> [--from-file <form>] --role <role>
jaiship contract add <ref> --section <id> --from-file <item> --role <role> [--id <id>]
jaiship contract add-batch <ref> --role <role> --from-file <writes.yaml>
jaiship contract revise <ref> --reason <text> --from-file <form> --role <role> [--finding RFIND-<nn>]
jaiship contract path-sync <ref> (--from-file <form> | --from-diff) --role <role>
jaiship contract classify <ref> [--paths <path,...>] [--confirm <flags> | --remove <flag> --reason <text>] --role <role>
jaiship contract show <ref> [--since-revision <n>]
jaiship contract ids <ref>
jaiship contract conflicts <ref> <ref>
```

Eight verbs, one work-item reference and one declared `--role` on every write. No
verb reads stdin and none prompts. The global `--json`, `--verbose` and
`--pretty` flags are accepted. Every write lands one commit whose message is
rendered from a `delivery.message.context.v1` object by the one message service:
`<changeType>(contract): <the verb>` — the stored contract's `changeType`, or the
creation form's, with `docs` as the write fallback and `chore` for a
classification — with the reason and one line per stored identifier in the body,
the stored title and `changeType`, the resulting revision and the operation
timestamp in the context, and `Refs`, `Contract-Revision`, `Role`, `Areas` and
`Generated-by` as the trailers.

## Inputs

- `<ref>` — the tracker work-item reference whose change folder holds the contract.
- `<ref> <ref>` for `contract conflicts` — exactly two tracker work-item references whose stored current-repository contracts are compared; a missing or unreadable contract refuses with the existing classified identities.
- `--from-file <path>` — the form, item, list or write pass a write reads. It is
  a file path, never stdin.
- `--role <role>` — `contract-author`, `acceptance-author`, `pm`, `owner` or
  `coder`. An undeclared value is `change.schema.invalid` naming the field.
  `contract path-sync` accepts only `contract-author` or `coder`; another
  declared role is refused `change.role.forbidden`.
- `--from-file <path>` for `path-sync` — a form naming one existing phase id
  (`phase`) and `add` and `remove` lists of compact path entries (`<path>` or
  `{path, access?, edit?}` with the compact defaults). Each list is bounded to
  32 entries per invocation (`CONTRACT_PATH_SYNC_MAX_ENTRIES`); an empty form,
  a list over the bound, or a malformed entry is `change.schema.invalid`.
- `--from-diff` for `path-sync` — mutually exclusive with `--from-file`;
  reconciles the declared paths from the committed diff only when the latest
  recorded `change.lint.v1` `gate.outcome` for the current HEAD has step
  `paths` as its only non-passing gate (a verdict outside `pass` and `skipped`,
  so `skipped` counts as passing) with reason `change.paths.unmodified` or
  `change.paths.out-of-scope`, no live surface-map finding, and no impact pin
  surviving reconciliation on the reconciled draft (adding the pinning path
  clears its pin). A removal that would leave a phase with no effective
  declared path refuses whole `change.schema.invalid` at field `paths` naming
  the phase and the `--from-file` form, and a declared write path the diff
  deleted or renamed refuses whole naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path).
- `--expect-revision <n>`, `--expect-generation <g>` — the value the writer read.
  A mismatch is `change.revision.stale` or `change.generation.stale` and reports
  the observed value.

## Behaviour

- `contract set <ref>` with no file prints the schema-derived form with the
  tool's proposals and the base revision, carrying no allocated identifier, and
  writes it under the local scratch root. With `--from-file` it writes the
  author-owned sections in one pass.
- `contract add` appends one item or a list and returns the allocated
  identifiers. `--id` names an existing item and updates it without renumbering.
- `contract add-batch <ref> --role <role> --from-file <writes.yaml>` appends a
  whole authoring pass in one call: the file holds a non-empty `writes` list,
  each entry becomes one `contract add` operation, the batch runs the same
  `state apply` transaction and lands exactly one commit. It is the default
  authoring path; `add` stays for one-off use. A failing operation lands none of
  the writes and restores the contract and the event log, and the commit body
  lists every stored identifier.
- `contract revise` writes a new revision, keeps every identifier, records the
  reason and cites `--finding` when given. A revise without `--reason` is
  refused before any write.
- `contract path-sync` in its `--from-file` form reconciles one existing
  phase's declared paths during delivery. It updates only that phase's `paths`
  (removing an exact removed path
  also removes it from that phase's steps), bumps the revision, keeps every
  identifier, writes only paths (no flags or classifications), appends one
  `contract.written` event with `throughCommand: "path-sync"` and the declared
  payload key set (`revision`, `sections`, `reason`, `throughCommand`), and
  lands one commit through the delivered write transaction; a replay returns
  the recorded result with no second revision, event or commit. The write
  records `generatedBy: contract path-sync@0.1.0`, which production
  `shippedGeneratedBy` and the harness `SHIPPED_GENERATED_BY` recognize so
  `lint change` provenance passes without a runtime override. An unknown phase
  is `change.ref.unresolved` naming the existing phases; an empty form,
  over-bound list, bare directory path, a stored contract whose pre-existing
  phase title fails the grammar or length rule, or any other write-time
  invariant violation refuses the whole write with zero bytes, no event and no
  commit. Declared-path overlap, `queue plan --overlap`, dispatch lane
  admission, `lint change` and surface-map classification read the same stored
  work paths; path-sync writes no flags, and a newly touched flagged or
  protected path still requires the normal `contract classify` or owner gate
  (no automatic declaration policy). The mutually exclusive `--from-diff` mode
  reconciles the declared paths from the diff after a current-HEAD path-only red
  `change.lint.v1` outcome (its only non-passing gate is `paths` with
  `change.paths.unmodified` or `change.paths.out-of-scope`, counting `skipped`
  as passing): each unmodified declared write path is removed from every phase
  and exact step path that declares it regardless of phase completion while
  every phase retains at least one effective declared path (emptying is judged
  on the net reconciled phase result after additions attributed to the phase,
  so a replacement path added in the same diff prevents the refusal, and a
  removal that would still leave a phase with no effective declared path
  refuses whole `change.schema.invalid` at field `paths` naming the phase and
  the `--from-file` form and instructing the caller to include the replacement
  add path in the same form, so a phase never empties), each
  out-of-scope diff path outside the change folder (a deleted path with
  `edit: delete`) is added to the phase
  attributed by a bounded 20-commit newest-first per-path walk that reads each
  path through a literal pathspec (`:(literal)<path>`) so glob metacharacters
  match only that exact path and skips
  commits carrying a `Contract-Revision` trailer and trailerless commits (last
  declared phase fallback), a declared write path the diff deleted or renamed
  refuses whole naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path)
  (`jaiship contract path-sync <ref> --from-file --role coder`), a modified
  protected path blocks the write whole
  and is never added, criteria proofs and phases stay unchanged, and one
  revision and one `contract.written` event record the reason naming every
  moved path and target phase with head-derived same-head replay. An over-cap generated `path-sync --from-diff` event payload (over the 4 KiB capsule payload cap) refuses whole `change.budget.exceeded` at field `paths` naming the `--from-file` route (`jaiship contract path-sync <ref> --from-file --role coder`) to split the moved paths across bounded 32-entry forms with zero bytes, no event and no commit. One exported domain function `evaluatePathSyncFromDiff` is the single exported clearability evaluation: it covers net-result emptying, live map findings, impact pins on the reconciled draft and the 4 KiB payload budget cap, and both the write trigger and production admission consume it with no private predicate copy.
- `contract classify` writes only `flags` and raises no content revision. With
  neither `--confirm` nor `--remove` it is the propose read: it prints each
  proposed flag with the fact that proposed it and writes no event, byte or
  revision. The three sources are the surface map's per-flag and protected
  patterns (`path`), the declared paths of the repository's delivered change
  contracts (`history`, where a path no delivered change declared proposes
  `first-of-a-kind`) and per-file line coverage below the map's threshold
  (`coverage`). The paths are the ticket's `--paths` at intake, the change's
  diff at the merge base at review, and the stored contract's declared paths
  when neither is supplied; each proposal prints the `--confirm` command and the
  correction command that applies or removes it. A mapped path whose flag the
  stored contract does not carry is reported as an escalation input. The PM's
  four flags are removed only with a `VFACT-`; the owner's four only after the
  owner's answer to a gate, recorded by
  `blockers answer <ref> <item-ref> --flag <flag>`.
- `contract show` renders the seven sections; `--since-revision` adds the
  sections written and the classifications recorded after that revision. Its
  machine envelope carries `changeType`, `deliveryRequest` and `squash` in both
  the full arm and the truncated arm, each absent when the contract declares
  none.
- `contract ids` prints every identifier with its kind, status, home and
  revision. Neither reader writes a byte.
- `contract conflicts <ref> <ref>` is the read-only same-repository conflict
  verdict: it accepts exactly two refs, reads both stored current-repository
  contracts, stamps both compiled scopes with the single current invocation
  repository identity and the merge-base `lockClasses` table, and returns
  `delivery.contract-conflicts.v1` (`verdict`, `conflictClass`, `lockClass`,
  `reason`, `overlappingPaths`, `order`) with no file, event or commit written.
  A hard overlap returns `serialize` with deterministic order (earliest stored
  contract write first, lexicographic ref tie-break; argument order never
  changes the result), a soft write overlap returns `parallel` with advisory
  order, a one-writer/one-reader soft overlap returns
  `parallel`/`read-only-overlap`, and disjoint or different-repository pairs
  return `parallel`/`disjoint`; shared writes under `tests/` classify as
  `test-overlap`, lockfiles and generated inventories as `generated-or-lockfile`,
  and the rest as `write-overlap`. Identical relative paths in unrelated
  repositories are not a conflict. Every contract path accepts the optional
  additive `lock: hard` and required non-empty `lockReason` escalation fields;
  a declaration naming `soft` or omitting or blanking `lockReason` is refused
  at schema and parse time naming the field, and a hard path is never demoted.

## Path-sync from the diff

`jaiship contract path-sync <ref> --from-diff --role contract-author|coder` is
mutually exclusive with `--from-file`. It triggers only when the latest recorded
`change.lint.v1` `gate.outcome` for the current HEAD has step `paths` as its
only non-passing gate (a verdict outside `pass` and `skipped`, so `skipped`
counts as passing) with reason `change.paths.unmodified` or
`change.paths.out-of-scope`, with no live surface-map finding and no impact pin
surviving reconciliation on the reconciled draft (adding the pinning path clears
its pin). An absent, malformed or stale-head outcome refuses whole
`change.ref.unresolved` at field `lint` naming `jaiship lint change <ref>`; a
green outcome, non-path failing gate or reason, or a live `change.map.narrowed`
or surviving `change.impact.undeclared` finding refuses whole
`change.schema.invalid` at field `paths` naming the blocking code and the
clearing action (`blockers answer <ref> <item-ref> --flag protected-path` or
restoring the removed pattern for a map finding, and
`jaiship contract path-sync <ref> --from-file --role coder` or an impact answer
for a pin), with zero bytes, no event and no commit.

The reconciliation removes each declared write path absent from the diff from
every phase and exact step path that declares it regardless of phase
completion while every phase retains at least one effective declared path, so
a mid-delivery run also removes later phases' not-yet-modified declared paths
while emptying is judged on the net reconciled phase result after additions
attributed to the phase: a replacement path added to the phase in the same
diff prevents the refusal, and a removal that would still leave a phase with
no effective declared path refuses whole `change.schema.invalid` at field
`paths` naming the phase and the `--from-file` form and instructing the caller
to include the replacement add path in the same form, so a phase never empties.
A declared write path the diff deleted or renamed (a non-path
`change.ref.unresolved` lint refusal) refuses whole `change.schema.invalid` at
field `paths` naming the path and the `--from-file` remove or revise action
with replacement-add guidance (include the replacement add path in the same
`--from-file` form when removing a phase's last path) (`jaiship contract
path-sync <ref> --from-file --role coder`), not a dead-end. It adds each out-of-scope diff
path outside the change folder
to the phase attributed by the newest commit touching it within a bounded
20-commit newest-first per-path walk that reads each path through a literal
pathspec (`:(literal)<path>`) so glob metacharacters match only that exact
path and skips commits carrying a
`Contract-Revision` trailer (contract-write and classification commits) and
trailerless commits carrying no recognized trailer, reading a `Phase: PH-nn`
trailer or the `PH-nn` of a `Step: PH-nn-Snn` trailer when that phase exists in
`work.phases` and otherwise the last declared phase. A path deleted by the diff is stored with
`edit: delete` and a failed per-path commit read falls back to the last declared
phase with the failure disclosed in the revision reason. A modified
`change.map.protected` path without its signed flag blocks whole and is never
added: the command refuses `change.schema.invalid` at field `paths` naming
`change.map.protected` with zero bytes, no event and no commit.

Criteria, facts, decisions, proofs, phases (ids, titles, goals, criteria,
verify, dependsOn, handover and executor), commands, flags, notes and every
identifier stay unchanged and only declared paths differ; no automatic
declaration policy is added. The write records one revision and one
`contract.written` event with `throughCommand: "path-sync"`,
`sections: ["work"]`, a reason naming every moved path and target phase,
`generatedBy: contract path-sync@0.1.0`, and one commit, with head-derived
replay safety so an identical same-head retry replays the recorded revision
while a retry after the commit moved HEAD is refused stale. `--from-file` keeps
its 32-entry-per-list bound, roles and refusal cases. When preflight admits and
the latest recorded `change.lint.v1` outcome is path-only red at the current
HEAD, `step done` admission refuses naming
`jaiship contract path-sync <ref> --from-diff --role coder` only when the
`pathOnlyMissClearable` fact is not false, admits under the preflight decision
without naming a dead-end command when `pathOnlyMissClearable` is false (the
diff reconciliation would refuse whole, including removing a phase's last
declared write path), and names
`jaiship lint change <ref>` when the outcome is stale or a `contract.written`
event follows it; the stale check runs first, before clearability is evaluated,
so one fresh lint run per step in the non-clearable state is intended.

## Write-time invariant gate

One pure validator runs inside the write transaction before commit for
`contract set`, `contract add`, `contract revise` and `contract path-sync`:

- A `PH-00` phase id is refused `change.schema.invalid` at
  `work.phases[i].id` naming the `PH-01` convention (contract identifiers start
  at `PH-01`).
- A bare directory path lacking a trailing slash is refused
  `change.schema.invalid` at its path field naming the trailing slash
  (`<path>/`), from the injected `pathIsDirectory` fact; an absent fact skips
  only the directory check. A trailing-slash directory, a glob and a regular
  file path are accepted.
- A phase title failing the shared verb-phrase grammar or the derived phase
  commit-subject bound is refused `change.phase.title.invalid` at
  `work.phases[i].title` naming the rule and the maximum title length. The
  derived subject is
  `${commitTypeForPhase(phaseId)}(<ref>): ${lowerFirst(title.trim())}`, capped
  at 72 UTF-16 code units (`COMMIT_MAX_SUBJECT_CHARS`); `commitTypeForPhase`
  returns `chore` for `PH-nn` (`COMMIT_DEFAULT_TYPE`), so the maximum title
  length is `68 - type.length - changeRef.length` UTF-16 code units (`57` for
  `chore` at ref `GH-526`, `59` for `fix`, `58` for `feat`).
- A projected plan-validation error is refused `change.schema.invalid` at the
  named plan field (the `work` section projected through `deriveContractPlan`
  and checked with `validatePlanValue`).

Every refusal writes zero bytes, appends no event and creates no commit. The
invariant gate reuses declared `change.*` codes and adds no schema field or error
code of its own; the separate impact hook declares `work.impactAnswers` and the
one `change.impact.undeclared` row.

## Impact scan and typed answers

For `contract set` and `contract revise` only, a second write-time hook after the
invariant gate evaluates `impactInputOf(document)` with the injected `ImpactFacts`
over the declared source paths and the bounded offline corpus:

- A declared source path is an existing declared work path under `packages/`,
  `scripts/`, `schemas/` or `.opencode/` with a source-like extension (`.ts`,
  `.tsx`, `.js`, `.mjs`, `.cjs`, `.json`, `.yaml`, `.yml`, `.md`); absent or
  `edit: add` paths, shell or extensionless files and paths under `tests/` or
  `doc/` are skipped.
- `sourceIdentifiersOf` derives only locally declared exported symbols (`export function`, `class`, `const`, `let`, `var`, `interface`, `type`, `enum` including `export function*` and async generator declarations, and local `export { ... }` lists without a `from` clause) from code files, and dotted contractual-code literals of three or more lowercase dot-separated segments from code string literals, JSON/YAML scalar values and backticked markdown outside fences; local names, comment text, prose, arbitrary quoted strings, arbitrary JSON/YAML keys and re-export barrel lists are never identifiers.
- Whole-token references are collected from `tests/**` and `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**` and `doc/planning/**` except `doc/planning/oss-tooling/**`; corpus files are bounded at 5000 files and 256 KiB per file while declared source paths are read without the 256 KiB cap, skipping `node_modules`, `dist` and `.git`; production tokenizes each corpus file once per composition into a cached token-to-files map; identifiers matching more than three corpus files are suppressed (the three-file ubiquity cutoff), bounding false positives without live corpus-count or exact-pin-total claims; pins sort deterministically and collapse to one per source path and referring file named by the lexicographically first linking identifier.
- A pin is declared when its path appears in any effective phase or step work path, any `proofs.tests` path or (for documents) `goal.docs`, and answered by the optional closed `work.impactAnswers` array of `{ path, reason }` entries, each a one-line path and a trimmed non-empty one-line reason with no leading or trailing whitespace (the schema pattern requires a non-whitespace character without surrounding whitespace; empty, whitespace-only, leading/trailing-whitespace and multi-line reasons are refused `change.schema.invalid` at `work.impactAnswers[i].reason`; canonical emission emits the field after `work.phases` and `work.commands`, `contract show` renders each path and reason, and an absent field leaves older contracts byte-identical).
- An undeclared and unanswered pin refuses `change.impact.undeclared` with field the pinning path and detail from the shared `impactPinDetail(pin)` helper naming the declared source path and linking identifier, writing zero bytes, appending no event and creating no commit. `contract add`, `add-batch`, `classify`, `path-sync` and `state migrate` do not run this refusal, lint change and preflight still check every stored contract, and an absent impact fact skips only this check.
- The shared `impactInputOf`/`impactPinDetail` helpers and one answer type declaration aliased `ContractImpactAnswer`/`ImpactAnswer` (plus the shared `impactBoundsDetail` helper) keep the write refusal, lint finding and preflight miss identical. `ImpactFacts.diagnostics()` returns `ImpactScanDiagnostics { scannedFiles, truncated, skippedOversize }`, derived lazily from the first lookup and skipped when nothing is scanned; `lint change` renders truncation at the injectable corpus file cap and sorted oversized corpus skips through `impactBoundsDetail` as the non-gating `change.impact.bounded` warning at field `work`, and the preflight `impact` check renders the same bounds in its detail.

## Static-check citations

`work.staticChecks` is an optional additive ordered array of unique cheap static
check identifiers — drawn only from `lint`, `format:check`, `check:boundaries`
and `new-code-naming` — that replaces the four-check default set run at delivery
completion before review. When the field is absent the default four apply
(`pnpm lint`, `pnpm format:check`, `pnpm check:boundaries` and
`bun run scripts/checks/new-code-naming.ts`), and existing contracts without the
field re-emit byte-identically with no migration. Each cited entry resolves to
its tool-origin `GATE_STEP_TABLE` argv vector outside the authored-command
policy, so citing `lint` or `format:check` never raises
`change.command.not-allowed` and is not collected as an authored command. An
empty list, duplicate identifier, non-string entry, unknown identifier or any
non-citable `GATE_STEP_TABLE` identifier including `typecheck`, `test-structure`
and `test` is refused `change.schema.invalid` at `work.staticChecks` or
`work.staticChecks[i]`; valid subsets round-trip through parse, compaction,
canonical emission, `contract show` and the machine schema.

## Owner gates

A change touching protected paths or protected/irreversible surfaces has its
owner gates materialized with `blockers sync <ref>` and signed by the owner with
`blockers answer <ref> <item-ref> --flag <flag>` before completion. The two
owner-signable add-ons are the `protected-path` owner gate (applicable when the
change touches the protected surface map) and the `irreversible` sign-off,
which includes the rollback plan add-on, and no owner signature is recorded for this change yet (GH-526).

## Delivery metadata

The optional delivery-facing header keys are emitted after `kind`:

- `changeType` is one of the eleven conventional commit types (`feat`, `fix`,
  `docs`, `chore`, `test`, `refactor`, `perf`, `build`, `ci`, `style`,
  `revert`).
- `deliveryRequest { title, description, closes? }` is the pull-request text.
  `title` is one line of at most 100 UTF-16 code units; `description` is
  non-empty and at most 16 384; `closes` is an optional boolean, default
  `false`, and asks the composed text to emit `Closes #<n>` instead of
  `Refs #<n>`.
- `squash { commitTitle, commitMessage }` is the landing title and message.
  `commitTitle` is one line of at most 100 UTF-16 code units; `commitMessage` is
  non-empty and at most 16 384.

`deliveryRequest` requires `changeType`, and `squash` requires `deliveryRequest`;
both dependencies bind in the schema and in the parser. When `changeType` and
`deliveryRequest` are both stored, `deliveryRequest.title` must parse as a
conventional header whose type equals `changeType`. A creation `contract set`
declares `changeType` and `deliveryRequest` and records
`deliveryMetadata: declared`; `add`, `add-batch`, `revise`, `path-sync` and `classify`
never force adoption, and a contract created before this change takes the derived
defaults.

The stored values are the authored delivery text and are never regenerated:
`jaiship message pr <ref>` composes the pull request title and body from
`deliveryRequest`, and `jaiship message landing <ref>` composes the landing pair
from `squash`. Neither command rewrites the authored bytes.

Only the contract author writes `proofs`. Any other role is refused
`change.role.forbidden` with a deterministic mechanical `RFIND-` in the command
envelope, and no finding store is written.

## Exit projection

A landed write is success data (the revision, the generation, the commit, the
allocated identifiers and the next allowed command). A refusal exits 1 with its
declared code, the observed revision or generation, the existing identifiers and
the next allowed command.

## Related

- [Change lifecycle](../../../../../guides/change-lifecycle.md)
- [Surface map](../../../../../spec/features/feature-config-layer.md) — the patterns a proposal reads, at the merge base
- [Message service](../../../../../spec/features/feature-commit-primitive.md) — the context, renderer and validator behind every write message
- [Pull request and landing text](../../../../../spec/features/feature-quality-gates-and-pr.md) — what `message pr` and `message landing` compose from the stored delivery metadata
- [Workflow family](../../../../../spec/features/feature-workflow-family.md) — the delivery-completion static check gate that reads `work.staticChecks`
- [`state`](state.md), [`decisions`](decisions.md)
