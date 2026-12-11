---
ados_distribution: redistributable
---
# `obligation` — the mutation family

`obligation mutate` is the reviewer's mutation command. It copies the tree to a
temporary directory, applies a declared fault set inside the copy, runs one
stored proof obligation's command under the delivered command policy, records one
host-local result and prints it. The source tree, the contract and the capsule
are never written.

## Help and version

```text
jaiship obligation --help
jaiship --version
```

## Grammar

```text
jaiship obligation mutate <ref> --id PROOF-<nn> [--fault-set <name>] --role reviewer
```

The global `--json`, `--verbose` and `--pretty` flags are accepted. No verb reads
stdin and none prompts.

## What runs where

The obligation is resolved from the stored contract (`proofs.obligations[]`, by
id) and its cited command is run under the command policy:

1. The worktree is copied to a temporary directory under the configured
   temporary root. The copy is scratch and is removed after the run.
2. The declared fault set is applied inside the copy. A fault whose literal
   occurs zero times or several times is refused; a fault set either applies
   deterministically or does not run.
3. The obligation's argument vector runs inside the copy through the delivered
   policy: the merge-base allowlist decides it, no shell is named, the
   environment is credential-free and the cwd stays inside the copy.
4. One result is appended to the host-local store under the configured project
   state root (`obligation-mutations/<ref>/mutation-results.jsonl`) and printed.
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

Each run records one `delivery.obligation-mutation.v1` line carrying the change,
the obligation, its criterion, the fault set, the command, the exit code, the
outcome, the policy decision id and the tool's own time. The status is:

| Status | Meaning |
|---|---|
| `killed` | the obligation's command failed under the fault |
| `survived` | the obligation's command passed, so the fault went unseen |
| `error` | the run timed out or could not complete |
| `refused` | the policy refused the cited vector |

A `survived` result is a coverage signal: the reviewer records it with
`review finding add`.

## Refusals

A missing `--id`, an id that is not `PROOF-<nn>`, a role other than `reviewer`,
an unknown obligation, a fault set outside `.jaiship/mutation/` and a command off
the allowlist all refuse before or instead of the run, with the delivered
identities (`change.ref.unresolved`, `change.command.not-allowed`,
`change.schema.invalid`). A refusal lands no record.

## What stays unchanged

The source tree, the contract and the committed capsule stay byte-identical. The
command writes no capsule event and no vault body; the recorded runs and the
evidence vault belong to a later change (NG-03).
