---
ados_distribution: redistributable
---
# `obligation` — the obligation run and mutation family

`obligation run` runs one obligation set on the base or candidate leg under the
delivered command policy and records status, counts, tree, duration,
environment fingerprint, evidence reference and a `gate.run` capsule event.
`obligation mutate` is the reviewer's mutation command: it copies the tree to a
temporary directory, applies a declared fault set (or reverts the change's
source files with `--removal`) inside the copy, runs one stored proof
obligation's command under the delivered command policy, records one host-local
result with a `gate.run` event and prints it. The source tree and the contract
are never written.

## Help and version

```text
jaiship obligation --help
jaiship --version
```

## Grammar

```text
jaiship obligation run <ref> --leg base|candidate [--scope acceptance] [--id PROOF-<nn>] [--json]
jaiship obligation mutate <ref> --id PROOF-<nn> [--fault-set <name>] [--removal] --role reviewer [--json]
```

The global `--json`, `--verbose` and `--pretty` flags are accepted. No verb reads
stdin and none prompts.

## Running an obligation

The obligation is resolved from the stored contract (`proofs.obligations[]`, by
id, or the acceptance/required set for the scope) and its cited command is run
under the command policy:

- `--leg base` materializes the merge-base tree by digest with the change's test
  files added once per change for `--scope acceptance`, and `--leg candidate`
  runs on the merge candidate.
- Each run records status, selected/executed/passed/failed/skipped counts,
  candidate and tree, command, duration, environment fingerprint (a digest over
  platform, architecture and resolved Bun, pnpm and Node versions) and an
  evidence reference in the host-level vault.
- A run appends a `gate.run` capsule event under the verify writer. The closed
  statuses are `PASS`, `FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `NOT_APPLICABLE`,
  `STALE` and `WAIVED`; only an `assertion-failure` red is red. Selected greater
  than executed is `ERROR` with `harness-error`, zero selected and zero executed
  is `SKIPPED`, a FAIL followed by a PASS is `FLAKY` and a retry keeps the
  earlier failure, and a moved merge base or changed candidate/obligation/
  watchlist/environment is `STALE`.

## What runs where for mutation

1. The worktree is copied to a temporary directory under the configured
   temporary root. The copy is scratch and is removed after the run.
2. The declared fault set is applied inside the copy (or, with `--removal`, the
   change's changed source files are reverted to the merge base). A fault whose
   literal occurs zero times or several times is refused; a fault set either
   applies deterministically or does not run.
3. The obligation's argument vector runs inside the copy through the delivered
   policy: the merge-base allowlist decides it, no shell is named, the
   environment is credential-free and the cwd stays inside the copy.
4. One result is appended to the host-local store under the configured project
   state root (`obligation-mutations/<ref>/mutation-results.jsonl`), with leg
   mutant and an evidence reference plus a `gate.run` event, and printed.
   Nothing is committed; the store is never part of the change folder.

## Fault sets

A fault set lives only under `.jaiship/mutation/` (OQ-04). The `--fault-set`
value is a plain name and resolves to `<name>.yaml`, `<name>.yml` or
`<name>.json` in that directory; a path, an absolute path or a `..` segment is
refused with `change.command.not-allowed`. Absent the flag, the tool reads the
`default` set. A fault set is declared as:

```yaml
name: default
mutations:
  - path: src/value.ts
    find: "return 1"
    replace: "return 2"
```

A mutation's `path` is repository-relative, `find` is the exact literal the copy
must contain once and `replace` is what the fault puts there.

## The result

Each mutation run records one `delivery.obligation-mutation.v1` line carrying
the change, the obligation, its criterion, the fault set, the command, the exit
code, the outcome, the policy decision id and the tool's own time. The status
is:

| Status | Meaning |
|---|---|
| `killed` | the obligation's command failed under the fault |
| `survived` | the obligation's command passed, so the fault went unseen |
| `error` | the run timed out or could not complete |
| `refused` | the policy refused the cited vector |

A `survived` result is a coverage signal: the tool records it as a material
coverage finding and the reviewer reports it.

## Refusals

A missing `--id`, an id that is not `PROOF-<nn>`, a role other than `reviewer`,
an unknown obligation, a fault set outside `.jaiship/mutation/` and a command off
the allowlist all refuse before or instead of the run, with the delivered
identities (`change.ref.unresolved`, `change.command.not-allowed`,
`change.schema.invalid`). A refusal lands no record.

## What stays unchanged

The source tree and the contract stay byte-identical through both run and
mutate; mutation never commits and never writes the change folder. Recorded
runs, `gate.run` capsule events and evidence bodies belong to the host-level
vault and the change capsule, never to the contract.
