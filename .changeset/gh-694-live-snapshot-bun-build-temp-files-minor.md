---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Keep Bun build scratch files and test dirty probes out of the shared live checkout:

- Run the Bun compiler in `scripts/build-binary.ts` from a private per-build scratch working directory under the target root's git-ignored `tmp/tmpdir`, removed in `finally`, keeping entry and outfile absolute and artifact identity, output bytes, default `dist` output and CLI behavior unchanged.
- Move TC-BIN-062's dirty tracked build probe to an isolated temporary git repository so live `doc/00-index.md` is never written, and add a PATH-stub regression proving the compiler child working directory is the private scratch directory and is cleaned after the build.
- Keep TC-WRITE-006 and TC-SLA-028 live-tree snapshots strict with no `.bun-build` filtering, and add a mutation control proving a working-tree or staged-index change still alters the snapshot.

Rollback: revert the change commits (the `scripts/build-binary.ts` scratch working directory, the artifact and live-snapshot test updates, and this changeset); no schema, state, migration, published-content or runtime effect exists.
