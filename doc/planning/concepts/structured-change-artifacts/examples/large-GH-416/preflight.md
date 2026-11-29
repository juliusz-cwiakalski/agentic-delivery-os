---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/preflight.md
---
# Preflight report on the contract

`jaiship preflight GH-416` on revision 7, the last one. The report is illustrative: the preflight does not exist. The counts are those of the contract in this folder. The three findings of the first run map one finding of the real reopen (the cause literal) and two corrections the real plan author made by hand.

| Check | Result |
|---|---|
| Cited paths | 22 distinct: 11 exist on the merge base, 11 are declared `add` |
| Cited anchors | 3; each resolves on the merge base |
| Cited commands | 9 distinct; each is on the allowlist and ran once under the command policy with its expected exit; none matches itself (the one search is scoped to `tests`) |
| Changed literals | 3, each searched across the code, the tests, the CI and the docs: the command count, the record kind, the cause vocabulary |
| Named gates | 3, each exists: `pnpm typecheck`, `pnpm test`, `pnpm check:prompt` |
| Criteria with an obligation | 7 of 7 |
| Checks of a typed block of the ticket | none: the ticket carries no typed block |
| Verdict | PASS |

## The first run, on revision 1

The verdict was FAIL with three mechanical findings. The preflight mints them without a materiality and without a round, and the lint verifies each fix.

| ID | Category | Finding | Closed by |
|---|---|---|---|
| RFIND-01 | fact | The contract names the cause token `protected-branch`; the seam emits `protected-ref`, and the first spelling occurs nowhere (the changed-literal search). | the lint, revision 2 |
| RFIND-02 | fact | A cited path does not exist: the help inventory is `packages/cli/src/help.ts`, not a `help/index.ts`. | the lint, revision 2 |
| RFIND-03 | process | The command count moves seventeen pinning suites, two mounting fixtures, the alias baseline and about ten pages; the work section declared one suite of them. | the lint, revision 2 |
