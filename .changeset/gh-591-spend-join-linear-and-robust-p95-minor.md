---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Make the spend join linear and the TC-SPEND-011 performance gate load-robust:
build one `eventsByRunId` index before the record loop so each record reads
only its own bucket with no per-record event scan (exact attribution semantics
and byte-identical output preserved), and measure TC-SPEND-011 with a per-fold
deterministic event-examination bound (one instrumented fold, at most
8 x (records + events) = 160 000 numeric-index reads) plus a process CPU-time
p95 budget of <= 2 s over 20 uninstrumented samples at 10 000 records
(nearest-rank p95, explicit 60 000 ms timeout), with wall-clock p95 printed as
a non-gated reference; reconcile the spend, cost-join and non-functional
performance-budget docs with the indexed linear join and the measurement method.
