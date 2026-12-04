# phase(1)

Status: M0-S10 shipped; M1-S14 shipped (GH-227) — atomic
record-plus-commit; the fold-derived mirror shipped in M4-S11 (GH-349).
Delivered contract.

## NAME

`phase` - the only write path for phase ledger state.

## SYNOPSIS

```
<binary> phase list <ref>
<binary> phase complete <ref> <phase> [--no-commit]
<binary> phase reopen <ref> <phase> <reason>
```

## DESCRIPTION

Schema-validated, idempotent transitions with a nine-row idempotency
matrix. Grammar is validated before any state inspection: an unknown phase
id, a reopen without a reason, or a surplus argument is
`input.value.rejected`. A reopen appends a transition carrying the exact
reason; reopening a phase that is not completed is a no-op that appends
nothing.

A completion lands the ledger transition and the conventional commit
atomically **by default** — both land or neither — computed from the
working tree and the plan source (`delivery` covers every delivery-kind
plan phase; a lifecycle phase with no plan-phase correspondence degrades to
`plan-absent`, and a change carrying a contract resolves the contract
projection first). `--no-commit` records the
transition alone for that call, and the `commit.phaseCommit` key
`commit.phaseCommit: false` disables the commit per product. A
completion with no stageable pending work lands the transition alone; an
already-completed phase is a no-op that appends nothing and creates no
commit. A re-run after an interruption converges on the durable
(record, commit) delta — the atomic record's own `commitSha` plus the
commit object, or the matching telemetry event, prove the commit side;
unreadable durable evidence is a platform fault, never commit-absent: it
completes exactly the missing side, never duplicates a record, and never
manufactures a commit. See [commit.md](commit.md).

The completion runs inside a delivery session, with or without
`--no-commit`; `list` and `reopen` are unaffected. The completion carries no
session refusal.

The pm-notes document is a mirror, and every branch that writes it derives the
target entry's `completed` from the post-transition fold — the completion the
append records, or the latest completion of the verified history on a
convergence-only branch — never from a lookup over the transition history.
`started` is written only when an entry is created and is never rewritten, a
reopen writes null (the fold's cleared value), and an already-converged re-run
reports the same fold value as its no-op evidence. The verified ledger is the
only phase truth; the derived projection and the pm-notes map are both derived
surfaces. A disagreement between the two surfaces is reported by
`lint <ref> --pm-notes --registry` as `lint.phases.divergent` and is never
repaired by a command.

## OPTIONS

- `<ref>` - change reference whose ledger is read or written.
- `<phase>` - canonical lifecycle phase id.
- `--no-commit` - record the completion without landing a commit (per
  call; it never overrides an explicit product disable).
- `<reason>` - reopen reason, required and non-empty.

## OUTPUT

Text: ledger table for `list`; the transition result for `complete` and
`reopen`.

Envelope `data`:

- `list`: `schemaVersion`, `changeRef`, `phases` (one entry each with
  `started` and `completed`, both nullable), `verifiedEmpty`, and
  `evidence` (`class`, `target`, `recordCount`, `verification`).
- `complete` / `reopen`: `changeRef`, `phase`, `operation`, `outcome`
  (`landed` | `no-op`), `timestamp`, `variant`, optional `reason`, optional
  `advisory` (`earlier-open` with `phases`, or `outside-required-set` with
  `phase` and `variant`), and `evidence` (`outcome`, plus `basis`,
  `completedAt`, `reason`, or `reconciliation` as applicable).
- Completion adds `atomic`, optional `commitSha`, optional `commitSkipped`
  (`opt-out-flag` | `config-disabled` | `skipped-no-pending-work` | `no-op`
  | `interrupted-atomic-no-pending-work`), optional `reconciliation`
  (`completed`: `commit` | `transition` | `intentional-no-op` |
  `existing-completion`, optional `basis`, optional `detail`), and, when a
  commit landed, `commit` (message `subject`, `stagedFiles`, `excluded`,
  `messageSource`, `transport`, `safety`, `telemetry`). On a landed
  completion the same message facts also appear at the top level
  (`subject`, optional `body`, `stagedFiles`, `excluded`, `messageSource`,
  `transport`, `safety`, `telemetry`).

## EXIT STATUS

0 listed, transitioned, or completed (with or without a commit); 1 invalid
phase, reopen without a reason, session-context refusal, staging blocked,
commitlint failure, safety STOP; 2 ledger unreachable, safety scan
unavailable, atomic abort with neither side landed.

## EXAMPLES

Default atomic completion:

```
$ <binary> phase complete GH-310 delivery --json
{
  "schemaVersion": 1,
  "runId": "r_01J8ZX7U5R",
  "exitCode": 0,
  "timing": { "started": "2026-11-18T12:41:07Z", "durationMs": 3100 },
  "data": {
    "changeRef": "GH-310",
    "phase": "delivery",
    "operation": "complete",
    "outcome": "landed",
    "timestamp": "2026-11-18T12:41:07Z",
    "variant": "full",
    "atomic": true,
    "commitSha": "7c31e9a",
    "subject": "feat(GH-310): scheduler lease acquisition and hand-off",
    "stagedFiles": ["packages/core/src/scheduler/lease.ts"],
    "excluded": {
      "forbiddenPaths": [],
      "oversizedBinaries": [],
      "untrackedNotStaged": ["tmp/scratch-notes.md"],
      "noiseStripped": [],
      "scopeDrift": []
    },
    "messageSource": "model",
    "transport": "core-inference",
    "safety": { "completed": true, "findings": [] },
    "telemetry": { "emitted": true },
    "evidence": { "outcome": "landed" }
  }
}
```

Transition alone, because nothing stageable is pending:

```
$ <binary> phase complete GH-310 delivery --json | cat
{"schemaVersion":1,"runId":"r_01J8ZXB2K9","exitCode":0,"timing":{"started":"2026-11-18T12:47:31Z","durationMs":220},"data":{"changeRef":"GH-310","phase":"delivery","operation":"complete","outcome":"landed","timestamp":"2026-11-18T12:47:31Z","variant":"full","atomic":false,"commitSkipped":"skipped-no-pending-work","evidence":{"outcome":"landed","basis":"skipped-no-pending-work"}}}
```

Re-run of a completion that recorded the transition alone: an intentional
no-op that cites the stored basis and creates no commit.

## STAGING AND ORDERING

A completion stages the mapped plan-phase scope union the change folder; a
lifecycle phase without a plan-phase correspondence contributes only the
change folder. The pm-notes transition is written before the commit act and
the pre-write bytes are restored if the act fails. Because the transition is
written into the change folder, a completion with no other stageable work
lands the transition alone as a record-only completion and creates no
commit, so `commit.staging-blocked-untracked` is unreachable for a
completion. The `commit` block carries the optional `scopeSource`
(`"contract-projection"`, `"plan-phase"` or `"plan-absent"`) that names the
plan source the staging set came from.

## ERRORS

`input.value.rejected`, `lint.*` (post-transition document conformance),
`state.*` (ledger failures),
`commit.commitlint-failed`, `commit.safety.secret-suspected`,
`commit.safety.scan-unavailable`, `commit.atomic-abort`.

## SEE ALSO

[commit.md](commit.md), [lint.md](lint.md), [verify-change.md](verify-change.md)

## HELP

`<binary> phase --help` prints usage, options, at least one example, exit codes,
and a see-also pointer. Root `<binary> --help` and `<binary> --version` are
self-description only: zero state, network, git, or configuration reads and
zero writes. The executable is a non-installed Bun bin; see the
[man page](../man-page.md).

