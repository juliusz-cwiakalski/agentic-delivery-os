# retro(1)

Status: Delivered M2 (GH-287 extends the delivered M1-S8 family; GH-556 adds
the read-only context-trace source and `retro collect --change <ref>`; GH-442
adds the read-only `retro conflicts <ref> --base <base>` conflict-prediction
audit). Implemented contract.

## NAME

`retro` - the retro evidence pipeline and the retro action registry: collect,
report, the `action` verb group (`file`, `close`, `list`), and the read-only
conflict-prediction audit `conflicts`.

## SYNOPSIS

```
<binary> retro collect [--level <name>] [--change <ref>]
<binary> retro report [--level <name>] [--json]
<binary> retro action file --owner <name> --owner-kind <kind> --verb <verb>
          --outcome <text> --tracker <ref> --due <date> --artifact <ref>
          --outcome-evidence <ref> --outcome-window <start>..<end>
          --rollback <text> [--window <name>] [--level <name>] [--json]
<binary> retro action close --action <id> [--route <route>] [--plane <plane>]
          [--decision <ref>] [--artifact <ref>] [--reason <text>]
          [--successor <id>] [--evidence <ref>] [--json]
<binary> retro action list [--window <name>] [--json]
<binary> retro conflicts <ref> --base <base> [--json]
```

## DESCRIPTION

`retro collect` and `retro report` are the delivered M1-S8 evidence pipeline:
they collect evidence from the independent keyed-chain sidecar into the retro
registry and fold a report over it. GH-556 appends `context-trace` as the eighth
evidence source: read-only collection over held root session trees including
harness-spawned delegate child sessions, written as bounded
`delivery.retro.context-trace.v1` summaries and classified
`delivery.retro.context-trace-absent.v1` records. `retro collect --change <ref>`
targets a completed or in-flight change explicitly (in-flight uses the
`nowMs - 3_600_000` window), appends additively on re-collect, and refuses an
unknown ref with `input.value.rejected` before any write. `--change` is accepted
only by collect: `retro report --change` and `retro action --change` refuse
`input.value.rejected`, and `--ref` stays undeclared.

The `action` verb group is the additive GH-287 surface inside the same command
family. `retro action file` validates the five-field contract (a named agent
role or human owner, a verb from add/remove/change/test/deploy, a measurable
outcome, a real tracker entry, a due date) plus the verification artifact, the
outcome verifier (a delayed metric window), and the rollback condition
all-or-nothing: a missing member or a present-but-non-conforming field is
refused with exit 1 under `retro.action-incomplete` naming the offending field,
and no action row is created. Filing dates come from the command's injected
clock.

`retro action close` records one explicit closure decision. `done` requires an
artifact and closes the artifact plane only; `deprioritized` requires a reason
and `superseded` requires a recorded successor, and each closes both planes in
that one decision, mooting the verification window by the decision and not by
time. `--plane outcome --evidence <ref>` records an explicit outcome decision
citing in-window verifier evidence. An incomplete attempt is refused under
`retro.closure-incomplete`; a decision targeting an already-closed plane is
refused under the same identity, naming the plane and its existing closure.

`retro action list` renders every recorded action with its owner, verb, level,
improvement window, age, derived aging state (`current`, `nudged` at 14 days
open since filing, `escalated` at 30 days or on a second missed due date), both
closure planes, and each window's open count and declared limit. An empty
registry is an explicit success with `actions: []`.

The improvement WIP limit is the fixed contract-data value 3: a filing into a
window at its limit is refused with exit 1 under `retro.wip-limit-exceeded`,
naming the window, its open count, and its limit, and no action row lands.
Aging is derived at read and render time; no scheduler or background write
exists.

`retro conflicts <ref> --base <base>` is the additive GH-442 read-only
conflict-prediction audit. One invocation audits one landed change: it resolves
the audited ref through the delivered landed-request discovery to a landed
change with a resolvable landed head (an unresolvable audited ref refuses
`input.value.rejected`), derives the audited diff range and the peer discovery
window from the audited landed record's own base facts (`baseSha`/`baseRef`)
when they resolve and falls back to the invocation `--base` otherwise (a
`--base`-less invocation with no resolvable recorded base facts refuses
`input.value.rejected`), reads every peer's stored contract at its landed head,
reads each landed diff through the bounded read port (at most 500 changed paths
per read, each read's remainder counted once in `diffPathsOmitted`),
recomputes every recorded prediction only through the delivered
`compileContractScope`/`evaluateContractConflict` engine stamped with the
single current invocation repository identity and the merge-base lock table,
and returns the machine payload `delivery.retro.conflict-audit.v1`. The audit
is a learning signal, never a gate: it exits 0 on every data outcome, writes no
file, event, contract, registry, sidecar or surface-map edit, and a composition
without the audit's injected facts refuses the verb at the command grammar.
Peer discovery is bounded by the delivered page caps (25 per page, 40 pages)
with counted truncation, discovered landed records carrying no resolvable
change ref are counted in the coverage census (`refLessRecords`) rather than
dropped, and peers deduplicate by ref keeping the latest landing; every
discovered landed change classifies exactly once in the fixed evaluation order
— an unreadable stored contract is a `contract-unreadable` absence row, a
readable contract whose Work section compiles to zero declared paths counts in
`withoutVerdict` with no row, and every verdict carrier appears exactly once
with complete data or exactly one closed absence reason (`landed-head-unavailable`,
`diff-unavailable`, `empty-diff`, `store-unreadable`): a resolvable read that
yields no changed paths is the `empty-diff` absence, never zero drift or rate 0.
The audited change's own `doc/changes/**` change folder is declared by the
capsule convention and never counts as undeclared drift, while actual shared
modified-path collisions still count. Missing or unavailable data is
reported as absence, never rendered as zero and never silently omitted.

## OPTIONS

| Option | Meaning |
|---|---|
| `--level <name>` | Retro level; declared names are `change`, `session`, `incident`, `window`, `project`, `fleet` (only `change` is implemented) |
| `--change <ref>` | Explicit change target for `retro collect` only (completed or in-flight); refused `input.value.rejected` on report and action; `--ref` stays undeclared |
| `--owner <name>` | Named owner: one agent role or one human (action file) |
| `--owner-kind <kind>` | `agent-role` or `human`; team-owned actions are refused |
| `--verb <verb>` | One of `add`, `remove`, `change`, `test`, `deploy` |
| `--outcome <text>` | Measurable outcome (bounded) |
| `--tracker <ref>` | Real tracker entry; a placeholder is refused |
| `--due <date>` | Due date |
| `--artifact <ref>` | Verification artifact (action file/close) |
| `--outcome-evidence <ref>` | Delayed-metric evidence (action file) |
| `--outcome-window <start>..<end>` | Verifier window (action file) |
| `--rollback <text>` | Rollback condition (action file) |
| `--window <name>` | Improvement window (action file/list) |
| `--base <base>` | Fallback Git ref for the audited diff range and the peer discovery window when the audited landed record carries no resolvable base facts (conflicts; a missing `--base` with no resolvable recorded base facts refuses `input.value.rejected`) |
| `--action <id>` | Action reference (action close) |
| `--route <route>` | `done`, `deprioritized`, or `superseded` (action close) |
| `--decision <ref>` | Explicit closure decision reference (action close) |
| `--reason <text>` | Deprioritize reason (action close) |
| `--successor <id>` | Superseding action reference (action close) |
| `--evidence <ref>` | In-window verifier evidence (action close) |
| `--plane <plane>` | `artifact` (default) or `outcome` (action close) |
| `--json` | Emit the machine envelope |
| `--help` | Show command help |
| `--version` | Show the binary version |

## OUTPUT

Collect `data`: `level`, `outcome` (`collected` | `no-target`), `selection`,
`counts`, and (for a collected run) `runId` and `truth`. Report `data` keeps the
four delivered keys `level`, `findings[]`, `followThrough[]`, and
`evidenceRefs[]`; follow-through entries carry the recorded action, a verdict
(`verified` | `unverified` | `unknown`), an optional artifact reference, and
registry provenance inside the entry. The additive optional `spend` citation and
`context` section may follow; `--level window` also carries `heldLandings` and
`heldLandingsOmitted`. Conflicts `data` is `delivery.retro.conflict-audit.v1`:
the audited change (`ref`, `base` — the effective diff base, its recorded base
facts when resolvable else the `--base` fallback — `landedHead`,
`contractRevision`), the declared-path drift (`undeclared` — changed paths no
declared path covers, with the audited change's own `doc/changes/**` change
folder exempt by convention — `unmodifiedDeclared`), one row per classified
peer (`confirmed` | `mispredicted` carrying the recorded prediction beside the
actual shared paths, or `absence` carrying exactly one closed reason), the
coverage census (`discovered`, `carriers`, `withoutVerdict`, `absenceRows`,
`truncated`, and the optional `refLessRecords` when ref-less discovered landed
records were counted), `falseSerialize` (predicted-`serialize` mispredictions,
counted outside the rate), `diffPathsOmitted`, `mispredictionRate` (the design-pack
share over the invocation's audit units — the audited change's own declared-path
audit plus each complete peer verdict row — as the units with an undeclared
path plus the false-parallel rows over the declaration units plus the rows with
complete data, rounded to 4 decimals and `null` on a zero denominator —
absence, never zero), the `mispredicted` flag (true exactly when the rate
numerator is nonzero), and the report-only `learningSignal` (`collisionPaths`,
`falseParallelPairs`).

### Context report section

When the selected run has context records, report `data.context` carries
`roles[]` sorted by role (root and delegate roles alike) and `absent[]` deduped
by harness, reason and code with summed sessions. Each role carries `role`,
`sessions`, `turnsBeforeFirstWrite`, top-five `mostReadPaths`, `readsTotal`,
`searches`, `searchShare` (4 decimals or 0), aggregated sorted `edits`,
`repeatSessions`, `repeatSessionReads`, `alreadyReadReads`, `alreadyReadShare`
(4 decimals or 0), `bundleComparison` (`available` | `unavailable`), and
`unservedPaths`; bundle comparison resolves the stored role through
`RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT`, mapping `readiness-reviewer` to
`pre-code-reader`. `retro report --level window` adds `changes[]`, aggregates
per role across contributing changes, and preserves the six delivered window
keys when no context records exist (`context` omitted). Human output renders the
additive context section only when `context` exists and stays unchanged when
absent.

Action `data`: `file` returns `actionId` and the recorded `action`; `close`
returns `actionId`, `route`, `plane`, `decision`, `artifactClosure`,
`outcomeClosure`, `windowState`, and the filed `verificationWindow`; `list`
returns `actions[]` (identity, owner, verb, level, window, measurable outcome,
tracker entry and corroboration state, due date, lapse count, verification
artifact, outcome verifier, rollback condition, filing instant, age, aging
state, both closure planes, and the verification-window state) plus `windows[]`
(per-window `openCount` and the declared `limit`).

## EXIT STATUS

0 filed, closed, listed, collected, reported, or an explicit `no-target`
collect; 1 a filing/closure/WIP refusal, a malformed evidence entry, a detected
chain break, a vacuous run, or an input/permission refusal; 2 an evidence or
registry store unreachable (torn store, missing key material) or a write refused
outside the collector seam.

## EXAMPLES

```
<binary> retro collect --level change
<binary> retro collect --change GH-556
<binary> retro report --level change --json
<binary> retro action file --owner agent-role:reviewer --owner-kind agent-role \
  --verb add --outcome "the guard rejects the malformed envelope" \
  --tracker GH-287 --due 2026-11-30 --artifact artifact:tests/guard.test.ts \
  --outcome-evidence metric:rejection-rate \
  --outcome-window 2026-12-01..2026-12-15 --rollback "revert the guard" \
  --window window-2026-11
<binary> retro action close --action action-1 --route done --decision decision-42 \
  --artifact artifact:tests/guard.test.ts
<binary> retro action list --window window-2026-11
```

## SEE ALSO

- [retro evidence pipeline specification](../../../../../spec/features/feature-retro-pipeline.md) - the evidence pipeline and report fold
- [retro action registry specification](../../../../../spec/features/feature-retro-action-registry.md) - records, filing, aging, closure planes, and the WIP limit
- [retro v1](../../m1/commands/retro.md) - the delivered M1-S8 snapshot page
- [contracts](../contracts.md) - the M2 contract catalogue
