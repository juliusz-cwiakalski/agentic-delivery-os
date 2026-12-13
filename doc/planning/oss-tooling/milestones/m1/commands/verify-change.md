# verify change(1)

Status: M0 shipped (M0-S8). Shipped behavior summarized; envelope
examples proposed for review.

## NAME

`verify change` - verify a delivery against the phase ledger and
classify the result tuple.

## SYNOPSIS

```
<binary> verify change <ref>
```

## DESCRIPTION

Reads the change's pm-notes ledger (variant-aware: full or LITE phase
set), verifies it against artifacts, and classifies the delivery result
tuple. Malformed notes are classified with a code, never a crash.

## OUTPUT

Text: per-phase completion and `result=`. Envelope `data`: `result`
(merged, blocked, pr-open, pr-open-unverified, failed, finished,
max-restarts, state-unverified, partial, noop-lane-permission,
noop-lane-nothing-to-do), `phaseLedger`, `missingPhases[]`,
`variant`.

## verify gate-run

Evaluates one declared gate tier and records exactly one `gate.outcome` under
that tier's gate-set identity. A green full-tier outcome whose product tree,
merge-base and toolchain identities equal the current ones is reused for an
evidence-only head: the reuse is appended at the current head with
`productTreeHash`, `baseTreeHash`, `toolchainHash`, `tier=full` and
`reusedFromSha`, and a re-run with the same head and identities appends nothing.
A fast-tier outcome is never accepted for a full-tier question, and a dirty
working tree runs the tier instead. The product tree identity covers the
committed tree and excludes `.changeset/` and the change's evidence artifacts
under `doc/changes/` while keeping its `chg-<ref>-contract.yaml`, so an
evidence-only commit reuses and a contract edit runs. The recorded event key is
the gate set, the head and the three hashes, so a moved base or toolchain at an
unchanged head records its own outcome rather than colliding with a reused one.

```
<binary> verify gate-run <ref> [--tier fast|full] [--head <sha>]
```

The full tier is the delivered `pnpm check` chain and records under
`delivery.merge.gates.v1`; the fast tier is the declared ten-step projection and
records under `delivery.gate.fast.v1`.

Text: `tier=`, `mode=`, `head=`, `gateSet=`, `overall=`, `appended=`, the three
identity hashes, `reusedFromSha` when reused, and one `step <id> exit=<n>` line
per spawned step. Envelope `data`: `schemaVersion`, `target`, `changeRef`,
`tier`, `head`, `mode`, `gateSet`, the three hashes, `reusedFromSha?`,
`appended`, `overall`, `steps[]`.

## EXIT STATUS

0 verified complete; 1 missing phases named; 2 state-unverified
(never exit-0 silence).

## EXAMPLES

```
$ <binary> verify change GH-301 --json
{
  "schemaVersion": 1,
  "runId": "r_01J8ZN7W5H",
  "exitCode": 0,
  "timing": { "started": "2026-11-18T13:30:00Z", "durationMs": 340 },
  "data": {
    "result": "pr-open",
    "variant": "full",
    "phaseLedger": { "completed": 11, "total": 11 },
    "missingPhases": []
  }
}
```

Incomplete ledger names the missing phases:

```
$ <binary> verify change GH-309 --json | cat
{"data":{"result":"blocked","variant":"full","phaseLedger":{"completed":9,"total":11},"missingPhases":["system_spec_update","pr_creation"]}}
```

## ERRORS

`verify.notes.malformed` (classified, never a crash),
`verify.variant.unknown`.

## SEE ALSO

[verify-gates.md](verify-gates.md), [lint.md](lint.md),
[merge.md](merge.md)

## HELP

`<binary> verify-change --help` prints usage, options, at least one example, exit codes,
and a see-also pointer. Root `<binary> --help` and `<binary> --version` are
self-description only: zero state, network, git, or configuration reads and
zero writes. The executable is a non-installed Bun bin; see the
[man page](../man-page.md).

