---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add a lifecycle recorder gate-battery concurrency limit to the lifecycle
quality-gates recorder: declare `verify.max-concurrent-gate-batteries` (integer >= 1, shipped
default 2), claim numbered atomic slot files under the resolved host root with
stale dead-pid reaping and finally release, emit one waiting line naming the
limit and holder change refs within 1 second while polling no faster than
5000 ms, and record `waitSeconds` as the optional sixth wait-record key on the
lifecycle `gate.outcome` payload.
