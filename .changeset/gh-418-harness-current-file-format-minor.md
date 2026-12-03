---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Move the agent and command definitions to the harness's current file format:
`.opencode/agents/*.md` and `.opencode/commands/*.md`, each file converted wholly
to V2 frontmatter (`permissions` rules, `subagent`, no V1 `tools`/`permission`
map and no sampling fields), with a V1-frontmatter invariant that fails a mixed
file and a declaration suite that pins the declaration surface against a
committed golden. The installer copies from the plural sources to the plural
global and local destinations by name and deletes nothing, so a duplicate
directory condition arises for an adopter who reinstalls without removing the
prior `agents`/`agent` and `commands`/`command` directories: the harness
double-loads both copies until they are removed. The uninstaller removes the
product's own definition files by name from the plural destinations and from the
prior singular `agent/` and `command/` directories when present, and never a
non-product file, so an adopter's own definitions stay. The `install status`
definitions-revision report is not part of this release; it remains outstanding
under #415.
