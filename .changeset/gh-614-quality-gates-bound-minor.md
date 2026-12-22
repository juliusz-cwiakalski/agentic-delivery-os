---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Bound and record the lifecycle quality-gates run.

- Add the adaptive `verify.quality-gates-bound-ms` key (floor 3,600,000 ms;
  otherwise `max(3_600_000, ceil(2.5 * median(last five completed runs)))`),
  print `boundMs`/`boundOrigin`/`elapsedMs`, and record finished aggregate step
  results in the `gate.outcome` payload alongside its existing identity.
- Execute each declared flat `&&` step of `scripts.check` in order under the
  shared bound, stop at the first non-zero or timed-out step, and keep the
  single-spawn fallback when no steps are derivable.
- Append one compact `delivery.quality-gates.run.v1` record per run to the
  repository-shared host-local `quality-gates-runs.jsonl` store with one atomic
  append, skipping malformed or torn trailing lines on read.
