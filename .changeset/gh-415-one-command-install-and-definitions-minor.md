---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

One command now installs the product and its OpenCode agent and command
definitions from one verified revision: `install` resolves the running build's
own checkout at the running commit and clean against it, copies only the
destination names that differ (by name, staged-and-renamed, deleting nothing),
and records the installed set in the existing install record under one optional
`definitions` group. `install status` reports the definitions condition
(`current`, `stale`, `modified`, `unknown`, `absent`) with the recorded and
running revisions and names the repair command; a definitions condition is
reported data and never refuses a completed artifact install. A checkout that
still carries uncommitted definition edits reports `source-dirty` and installs no
definition, repaired by reverting and re-running the same artifact or by
committing, rebuilding at the new commit, and running the new build. The shell
installer's global install now defaults to `main-tools` with `main` selectable by
flag, and delegates only to an artifact whose build-token commit is a prefix of
the checkout's full `HEAD`. The definitions are not removed by `install
uninstall`; the shell uninstaller's by-name removal is not durable on a managed
host, and a global install withholds the seed from a host whose brand install
path holds foreign content, naming `install` as the update path.
