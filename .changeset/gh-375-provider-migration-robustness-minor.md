---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Make the one-time legacy provider migration isolate each source: a skipped
source is reported with its path, one closed reason and its line, while the
other sources still map; a partial verdict returns the proposal and report as
data at exit 1; a run whose sources map no name refuses `no-mappable-source`;
`--file` names profile files by bare basename; and the declared byte cap rises
to 262,144 so the shipped hook is refused for its construct rather than its
size. The operator guides carry the dynamic-profile conversion and hook
procedure proved with `provider simulate`.
