---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Run the gate battery's main test child with a default `--parallel=2` worker setting and isolate contention-sensitive live-tree reader suites into a dedicated serial child, while keeping the final wall-clock budget child serial and refusing narrowing flags.
