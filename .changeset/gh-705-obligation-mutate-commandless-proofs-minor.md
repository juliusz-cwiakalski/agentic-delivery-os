---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Align obligation mutation command resolution with obligation run:

- Resolve `obligation mutate`'s stored obligation command through the shared resolver `obligation run` uses, so a command-less method test proof resolves its declared `proofs.tests` path or id to `[bun, test, <testFile>]` with `cwd` `.` and origin `tool` and mutates under `--fault-set` and `--removal`.
- Name the accepted proof shapes in the `change.ref.unresolved` refusal detail for a genuinely missing runnable command (a method test obligation citing a declared `proofs.tests` path or id, or a method command obligation citing an inline command spec or named work command), while a repository gate citation stays refused as not a policy vector.
- Add regression cases for run/mutate resolution parity, command-less fault-set and removal execution, and accepted-shape refusal wording, and reconcile the verify-gates and command-policy specifications.

Rollback: revert the resolver, test and specification edits and remove this changeset; no schema, state, data or migration effect exists, so restoring the prior source, tests, docs and changeset is a normal revert.
