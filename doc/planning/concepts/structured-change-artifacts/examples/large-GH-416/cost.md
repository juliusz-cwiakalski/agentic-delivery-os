---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/cost.md
---
# Cost view

`jaiship spend change GH-416` as the tool would print it. The totals and the reads are the real figures of `10-evidence.md`. The live view is a join of the harness telemetry by `runId`, to the phase and the gate of each run. The tool did not exist for the real delivery, so no event carries a `runId` to join on and no figure exists per phase. The record is one row per change in `measurement-baseline.yaml`, written by the closeout. The PM brief never shows a figure from this view.

```text
change: GH-416   shape: phased   phases: 3   flags: 5 (4 at intake, 1 added at review round 1)
source: the harness telemetry, joined by runId to the phase and the gate of each run, opened read-only
record: one row per change in measurement-baseline.yaml, written by the closeout

Totals, as delivered
  input tokens         3.69M
  output tokens        736k
  wall clock           9.7h, of which 4.8h parked
  diff                 129 files, about 12.6k inserted lines, 383 deleted
  input per 1k lines   397k, on the 9.3k changed lines measured before the final commit

Reads of the four artifacts through the read tool, as delivered
  role                spec   test plan   plan   ledger   about MB
  readiness-reviewer      9          15     21        3       6.2
  spec-writer            23           2      0        1       2.7
  plan-writer             2           3     13        1       2.5
  coder                  2           4      3        2       1.3
  PM                     6           0      1        8       1.0
  test-plan-writer       2           2      0        1       0.6
  decision-advisor       2           0      2        1       0.5
  toolsmith              2           0      1        0       0.3
  total                 48          26     41       17      15.1    about 35 times the 435KB artifact set

Per phase: PH-01, PH-02, PH-03: not recorded for this change

Per gate: rounds and findings are recorded; minutes and tokens are not
  pre-code reader   3 rounds, 7, 3 and 1 material findings, then the PM's decision at the ceiling
  reviewer          3 rounds by the rules, 6, 3 and 0 material findings; the real change ran 2
  gates             one run on the final candidate: 13177 pass, 4 skip, 0 fail
```
